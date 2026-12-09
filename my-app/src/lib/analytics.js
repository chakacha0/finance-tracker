import { amountInBase } from "./currency";

export function financialRows(operations, baseCurrency) {
  return operations
    .filter(({ type }) => type === "income" || type === "expense")
    .map((operation) => ({ ...operation, amount: amountInBase(operation, baseCurrency) }));
}

export function mainCategory(operation, byId) {
  const category = byId.get(operation.categoryId);
  return byId.get(category?.parentId) || category;
}

export function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function lastTwelveMonths(now = new Date()) {
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
    return { key: monthKey(date), date };
  });
}

export function flowReport(rows, categories, type, now = new Date()) {
  const months = lastTwelveMonths(now).map((month) => ({ ...month, amount: 0, missing: 0 }));
  const monthByKey = new Map(months.map((month) => [month.key, month]));
  const byId = new Map(categories.map((category) => [category.id, category]));
  const amounts = new Map();
  let total = 0;
  let count = 0;
  let missing = 0;
  let largest = null;
  for (const row of rows) {
    if (row.type !== type) continue;
    const month = monthByKey.get(row.date.slice(0, 7));
    if (!month) continue;
    count += 1;
    if (row.amount === null) {
      missing += 1;
      month.missing += 1;
      continue;
    }
    month.amount += row.amount;
    total += row.amount;
    if (largest === null || row.amount > largest.amount) largest = row;
    const name = mainCategory(row, byId)?.name || row.category || "Без категории";
    amounts.set(name, (amounts.get(name) || 0) + row.amount);
  }
  const groups = [...amounts.entries()].filter(([, amount]) => amount > 0).sort((a, b) => b[1] - a[1]);
  return { months, groups, total, count, missing, largest };
}

export function budgetReport(rows, categories, now = new Date()) {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const budgets = categories
    .filter((category) => category.type === "expense" && !category.parentId && category.budget > 0)
    .map(({ id, name, budget }) => ({ id, name, limit: budget, spent: 0, missing: 0 }));
  const byBudget = new Map(budgets.map((budget) => [budget.id, budget]));
  const currentMonth = monthKey(now);
  for (const row of rows) {
    if (row.type !== "expense" || !row.date.startsWith(currentMonth)) continue;
    const budget = byBudget.get(mainCategory(row, byId)?.id);
    if (!budget) continue;
    if (row.amount === null) budget.missing += 1;
    else budget.spent += row.amount;
  }
  for (const budget of budgets) {
    budget.spent = Math.round(budget.spent * 100) / 100;
  }
  return budgets.sort((a, b) => (b.spent / b.limit) - (a.spent / a.limit));
}

export function groupAmountsByCurrency(items, value) {
  const groups = new Map();
  for (const item of items) {
    groups.set(item.currency, (groups.get(item.currency) || 0) + value(item));
  }
  return [...groups.entries()];
}
