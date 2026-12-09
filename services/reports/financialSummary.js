const { Op } = require("sequelize");
const { addBaseAmounts } = require("../../utils/addBaseAmounts");
const { DEFAULT_CURRENCY } = require("../../utils/currencies");
const { normalizeDate } = require("../../utils/exchangeRates");
const { transactionPeriod } = require("./transactionDates");

const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const dateKey = (date) => date.toISOString().slice(0, 10);

function previousPeriod(period) {
  if (!period.from || !period.to) return null;
  const start = Date.parse(`${period.from}T00:00:00Z`);
  const end = Date.parse(`${period.to}T00:00:00Z`);
  const day = 86400000;
  const previousEnd = start - day;
  const previousStart = previousEnd - (end - start);
  // DATEONLY and the API accept years 0001–9999 only.
  if (new Date(previousStart).getUTCFullYear() < 1) return null;
  return { from: dateKey(new Date(previousStart)), to: dateKey(new Date(previousEnd)) };
}

function summarize(rows, categories) {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const totals = { income: 0, expense: 0 };
  const missing = { income: 0, expense: 0 };
  const groups = { income: new Map(), expense: new Map() };
  const months = new Map();
  for (const row of rows) {
    const type = row.type;
    const month = row.date.slice(0, 7);
    if (!months.has(month)) months.set(month, { month, income: 0, expense: 0, missing: { income: 0, expense: 0 } });
    const bucket = months.get(month);
    if (row.baseAmount === null) {
      missing[type]++;
      bucket.missing[type]++;
      continue;
    }
    const amount = Number(row.baseAmount);
    totals[type] += amount;
    bucket[type] += amount;
    const category = byId.get(row.categoryId);
    const name = byId.get(category?.parentId)?.name || category?.name || row.category || "Без категории";
    groups[type].set(name, (groups[type].get(name) || 0) + amount);
  }
  const categoriesFor = (type) => [...groups[type]].map(([name, amount]) => ({
    name, amount: round(amount), percent: totals[type] ? round(amount / totals[type] * 100) : null,
  })).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, "ru"));
  return {
    income: round(totals.income), expense: round(totals.expense),
    operationCount: rows.length, missing,
    incomeCategories: categoriesFor("income"), expenseCategories: categoriesFor("expense"),
    dynamics: [...months.values()].sort((a, b) => a.month.localeCompare(b.month))
      .map((month) => ({ ...month, income: round(month.income), expense: round(month.expense) })),
  };
}

async function prepareFinancialSummary(models, rateService, userId, definition) {
  const { period, currency, filters } = definition;
  const previous = previousPeriod(period);
  const where = { userId, type: { [Op.in]: ["income", "expense"] } };
  if (filters.accountIds.length) where.accountId = { [Op.in]: filters.accountIds };
  if (period.from) where[Op.and] = transactionPeriod(previous?.from || period.from, period.to);
  else where.date = { [Op.ne]: null };

  const [transactions, categories, user] = await Promise.all([
    models.Transaction.findAll({ where, raw: true }),
    models.Category.findAll({ where: { userId }, attributes: ["id", "name", "parentId"], raw: true }),
    models.User.findByPk(userId, { attributes: ["baseCurrency"], raw: true }),
  ]);
  // Legacy operations without currency use the user's base currency, not the requested display currency.
  const converted = await addBaseAmounts(rateService, currency, transactions.map((row) => ({
    ...row, date: normalizeDate(row.date), currency: row.currency || user?.baseCurrency || DEFAULT_CURRENCY,
  })));
  const current = summarize(converted.filter((row) => !period.from || row.date >= period.from), categories);
  const prior = previous ? summarize(converted.filter((row) => row.date < period.from), categories) : null;
  const complete = !current.missing.income && !current.missing.expense;
  const netFlow = complete ? round(current.income - current.expense) : null;
  const savingsRate = complete && current.income > 0 ? round(netFlow / current.income * 100) : null;
  const insights = [];
  if (!complete) insights.push("Некоторые операции не включены в суммы: отсутствуют курсы валют.");
  else if (!current.operationCount) insights.push("За выбранный период операций нет.");
  else if (netFlow > 0) insights.push("Доходы за период превысили расходы.");
  else if (netFlow < 0) insights.push("Расходы за период превысили доходы.");
  else insights.push("Доходы и расходы за период равны.");
  if (savingsRate !== null) insights.push(`Норма сбережений составила ${savingsRate}%.`);
  return {
    type: definition.type, title: definition.title, period, currency,
    metrics: { income: current.income, expense: current.expense, netFlow, savingsRate, operationCount: current.operationCount, missing: current.missing },
    incomeCategories: current.incomeCategories, expenseCategories: current.expenseCategories,
    dynamics: current.dynamics,
    comparison: prior ? {
      period: previous, income: prior.income, expense: prior.expense, missing: prior.missing,
      incomeChange: !current.missing.income && !prior.missing.income ? round(current.income - prior.income) : null,
      expenseChange: !current.missing.expense && !prior.missing.expense ? round(current.expense - prior.expense) : null,
    } : null,
    insights,
  };
}

module.exports = { prepareFinancialSummary };
