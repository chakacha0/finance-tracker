const { Op } = require("sequelize");
const { TYPES, ReportError } = require("./contract");

function unavailableSelection() {
  return new ReportError(400, "INVALID_REPORT_SELECTION", "Некоторые выбранные данные недоступны для этого отчёта.");
}

async function selectedIds(model, userId, ids, scope, transaction) {
  if (!ids.length) return [];
  const rows = await model.findAll({
    attributes: ["id"], where: { ...scope, userId, id: { [Op.in]: ids } }, transaction, raw: true,
  });
  if (rows.length !== ids.length) throw unavailableSelection();
  return ids;
}

const sources = {
  async [TYPES.FINANCIAL_SUMMARY]({ Account }, userId, filters, transaction) {
    return { accountIds: await selectedIds(Account, userId, filters.accountIds, {}, transaction) };
  },

  async [TYPES.TRANSACTIONS]({ Account, Category }, userId, filters, transaction) {
    const { accountIds, categoryIds, subcategoryIds, operationType } = filters;
    const type = operationType && operationType !== "transfer" ? { type: operationType } : {};
    const parentId = categoryIds.length ? { [Op.in]: categoryIds } : { [Op.ne]: null };
    const [accounts, categories, subcategories] = await Promise.all([
      selectedIds(Account, userId, accountIds, {}, transaction),
      selectedIds(Category, userId, categoryIds, { ...type, parentId: null }, transaction),
      selectedIds(Category, userId, subcategoryIds, { ...type, parentId }, transaction),
    ]);
    return { ...filters, accountIds: accounts, categoryIds: categories, subcategoryIds: subcategories };
  },

  async [TYPES.BUDGET_EXECUTION]({ Category }, userId, filters, transaction) {
    const { categoryIds, budgetIds } = filters;
    if (categoryIds.length && budgetIds.some((id) => !categoryIds.includes(id))) throw unavailableSelection();
    // Budgets are monthly limits on top-level expense categories; their IDs are category IDs.
    const scope = { type: "expense", parentId: null, budget: { [Op.gte]: 0 } };
    await selectedIds(Category, userId, [...new Set([...categoryIds, ...budgetIds])], scope, transaction);
    return filters;
  },

  async [TYPES.DEPOSITS]({ Deposit }, userId, filters, transaction) {
    const scope = { status: filters.status ?? { [Op.in]: ["active", "closed"] } };
    if (filters.currency) scope.currency = filters.currency;
    const depositIds = await selectedIds(Deposit, userId, filters.depositIds, scope, transaction);
    return { ...filters, depositIds };
  },
};

async function prepareSources(models, userId, definition, transaction) {
  const filters = await sources[definition.type](models, userId, definition.filters, transaction);
  return { ...definition, filters };
}

module.exports = { prepareSources };
