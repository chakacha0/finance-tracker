const { Op } = require("sequelize");
const { addBaseAmounts } = require("../../utils/addBaseAmounts");
const { DEFAULT_CURRENCY } = require("../../utils/currencies");
const { normalizeDate } = require("../../utils/exchangeRates");
const { transactionPeriod } = require("./transactionDates");
const { ReportError } = require("./contract");

const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

async function prepareTransactions(models, rateService, userId, definition) {
  const { period, currency, filters } = definition;
  const { accountIds, categoryIds, subcategoryIds, operationType, minAmount, maxAmount } = filters;
  const date = period.from ? { [Op.between]: [period.from, period.to] } : undefined;
  const [accounts, categories, user] = await Promise.all([
    models.Account.findAll({ where: { userId }, attributes: ["id", "name", "currency"], raw: true }),
    models.Category.findAll({ where: { userId }, attributes: ["id", "name", "parentId"], raw: true }),
    models.User.findByPk(userId, { attributes: ["baseCurrency"], raw: true }),
  ]);
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const where = { userId };
  const transactionWhere = { ...where };
  if (date) transactionWhere[Op.and] = transactionPeriod(period.from, period.to);
  if (operationType && operationType !== "transfer") transactionWhere.type = operationType;
  if (accountIds.length) transactionWhere.accountId = { [Op.in]: accountIds };
  if (categoryIds.length || subcategoryIds.length) {
    const included = subcategoryIds.length ? subcategoryIds : categories
      .filter((category) => categoryIds.includes(category.id) || categoryIds.includes(category.parentId))
      .map((category) => category.id);
    transactionWhere.categoryId = { [Op.in]: included };
  }
  const transferWhere = { ...where };
  if (date) transferWhere.date = date;
  if (accountIds.length) transferWhere[Op.or] = [
    { fromAccountId: { [Op.in]: accountIds } }, { toAccountId: { [Op.in]: accountIds } },
  ];
  const [transactions, transfers] = await Promise.all([
    operationType === "transfer" ? [] : models.Transaction.findAll({ where: transactionWhere, raw: true }),
    (operationType && operationType !== "transfer") || categoryIds.length || subcategoryIds.length
      ? [] : models.Transfer.findAll({ where: transferWhere, raw: true }),
  ]);

  const rows = transactions.map((item) => {
    const category = categoryById.get(item.categoryId);
    const account = accountById.get(item.accountId);
    return {
      id: item.id, date: normalizeDate(item.date), type: item.type,
      name: item.description || category?.name || item.category || "Операция",
      category: category?.name || item.category || "Без категории",
      account: account ? { id: account.id, name: account.name } : null,
      amount: Number(item.amount), currency: item.currency || null, comment: item.description || null,
      conversionCurrency: item.currency || user?.baseCurrency || DEFAULT_CURRENCY,
    };
  });
  for (const item of transfers) {
    const from = accountById.get(item.fromAccountId);
    const to = accountById.get(item.toAccountId);
    // Both sides must still belong to the owner, even for inconsistent legacy records.
    if (!from || !to) continue;
    rows.push({
      id: item.id, date: normalizeDate(item.date), type: "transfer", name: item.description || "Перевод",
      category: null, account: { id: from.id, name: from.name },
      destinationAccount: { id: to.id, name: to.name }, destinationAmount: Number(item.toAmount), destinationCurrency: to.currency,
      amount: Number(item.fromAmount), currency: from.currency, comment: item.description || null,
      conversionCurrency: from.currency,
    });
  }
  const converted = await addBaseAmounts(rateService, currency, rows.map((row) => ({
    ...row, originalCurrency: row.currency, currency: row.conversionCurrency,
  })));
  if ((minAmount !== null || maxAmount !== null) && converted.some((row) => row.baseAmount === null)) {
    throw new ReportError(503, "REPORT_RATE_UNAVAILABLE", "Не удалось получить курсы для фильтра по сумме.");
  }
  const selected = converted.filter((row) => (minAmount === null || row.baseAmount >= minAmount) &&
    (maxAmount === null || row.baseAmount <= maxAmount));
  const totals = { income: 0, expense: 0 };
  const missing = { income: 0, expense: 0 };
  for (const row of selected) {
    if (row.type === "transfer") continue;
    if (row.baseAmount === null) missing[row.type]++;
    else totals[row.type] += row.baseAmount;
  }
  const operations = selected.map(({ originalCurrency, conversionCurrency, ...row }) => ({ ...row, currency: originalCurrency }))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.id - a.id || a.type.localeCompare(b.type));
  return {
    type: definition.type, title: definition.title, period, currency,
    metrics: { operationCount: operations.length, income: round(totals.income), expense: round(totals.expense),
      netFlow: missing.income || missing.expense ? null : round(totals.income - totals.expense), missing },
    operations,
  };
}

module.exports = { prepareTransactions };
