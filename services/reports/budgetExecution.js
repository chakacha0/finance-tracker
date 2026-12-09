const { Op } = require("sequelize");
const { addBaseAmounts } = require("../../utils/addBaseAmounts");
const { DEFAULT_CURRENCY } = require("../../utils/currencies");
const { ReportError } = require("./contract");
const { transactionPeriod } = require("./transactionDates");

const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

function currentMonthBounds(timeZone, now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${parts.year}-${parts.month}-01`, to: `${parts.year}-${parts.month}-${lastDay}`, today: `${parts.year}-${parts.month}-${parts.day}` };
}

async function prepareBudgetExecution(models, rateService, userId, definition, now = new Date()) {
  const { period, currency, filters } = definition;
  const [categories, user] = await Promise.all([
    models.Category.findAll({ where: { userId, type: "expense" }, attributes: ["id", "name", "parentId", "budget"], raw: true }),
    models.User.findByPk(userId, { attributes: ["baseCurrency"], raw: true }),
  ]);
  const budgets = categories.filter((category) => category.parentId == null && category.budget != null && Number(category.budget) >= 0 &&
    (!filters.categoryIds.length || filters.categoryIds.includes(category.id)) &&
    (!filters.budgetIds.length || filters.budgetIds.includes(category.id)));
  const byCategory = new Map(categories.map((category) => [category.id, category.parentId ?? category.id]));
  const selectedIds = new Set(budgets.map((budget) => budget.id));
  const categoryIds = categories.filter((category) => selectedIds.has(byCategory.get(category.id))).map((category) => category.id);
  const where = { userId, type: "expense", categoryId: { [Op.in]: categoryIds } };
  if (period.from) where[Op.and] = transactionPeriod(period.from, period.to);
  const transactions = categoryIds.length ? await models.Transaction.findAll({ where, raw: true }) : [];
  const baseCurrency = user?.baseCurrency || DEFAULT_CURRENCY;
  const converted = await addBaseAmounts(rateService, baseCurrency, transactions.map((item) => ({
    ...item, currency: item.currency || baseCurrency,
  })));
  const sums = new Map(budgets.map((budget) => [budget.id, { spent: 0, missing: 0 }]));
  for (const item of converted) {
    const sum = sums.get(byCategory.get(item.categoryId));
    if (!sum) continue;
    if (item.baseAmount === null) sum.missing++;
    else sum.spent += item.baseAmount;
  }

  const month = currentMonthBounds(period.timeZone, now);
  const currentMonth = period.from === month.from && period.to === month.to;
  // Limits have no historical version. A current-month limit is a current snapshot.
  let displayRate = 1;
  if (budgets.length && currency !== baseCurrency) {
    try {
      const [from, to] = await Promise.all([rateService.getRate(baseCurrency, month.today), rateService.getRate(currency, month.today)]);
      displayRate = from / to;
    } catch (error) {
      displayRate = null;
    }
  }
  let items = budgets.map((budget) => {
    const sum = sums.get(budget.id);
    const planned = currentMonth && displayRate !== null ? round(Number(budget.budget) * displayRate) : null;
    const actual = !sum.missing && displayRate !== null ? round(sum.spent * displayRate) : null;
    const comparable = planned !== null && actual !== null;
    return {
      id: budget.id, name: budget.name, category: budget.name, planned, actual,
      remaining: comparable ? round(planned - actual) : null,
      utilization: comparable && Number(budget.budget) > 0 ? round(sum.spent / Number(budget.budget) * 100) : null,
      exceeded: comparable ? round(sum.spent) > Number(budget.budget) : null, missingRates: sum.missing,
    };
  });
  if (filters.exceededOnly && items.some((item) => item.exceeded === null)) {
    throw new ReportError(409, "BUDGET_COMPARISON_UNAVAILABLE", "Нельзя отфильтровать превышения: данные для сравнения недоступны.");
  }
  if (filters.exceededOnly) items = items.filter((item) => item.exceeded);
  const allPlanned = items.every((item) => item.planned !== null);
  const allActual = items.every((item) => item.actual !== null);
  const planned = allPlanned ? round(items.reduce((sum, item) => sum + item.planned, 0)) : null;
  const actual = allActual ? round(items.reduce((sum, item) => sum + item.actual, 0)) : null;
  const comparable = planned !== null && actual !== null;
  const exceededCount = items.every((item) => item.exceeded !== null) ? items.filter((item) => item.exceeded).length : null;
  return {
    type: definition.type, title: definition.title, period, currency,
    planBasis: currentMonth ? "current_month_snapshot" : "unavailable",
    metrics: { planned, actual, remaining: comparable ? round(planned - actual) : null,
      utilization: comparable && planned > 0 ? round(actual / planned * 100) : null, exceededCount },
    budgets: items,
    chart: items.map(({ id, name, planned: plan, actual: fact }) => ({ id, name, planned: plan, actual: fact })),
    insights: [exceededCount === null ? "Количество превышенных бюджетов определить невозможно: данные для сравнения недоступны." :
      `Количество превышенных бюджетов: ${exceededCount}.`],
  };
}

module.exports = { prepareBudgetExecution };
