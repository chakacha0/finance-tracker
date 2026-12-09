const { fn, col, Op } = require("sequelize");
const { ACCOUNT_MOVEMENTS } = require("./deposits");

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const OVERDRAFT_ERROR = "Недостаточно средств. Для этого счёта нельзя уходить в минус.";

// Движение денег по счетам пользователя: доходы − расходы, переводы и вклады.
async function movements(models, userId, t) {
  const { Transaction, Transfer, Deposit, DepositOperation } = models;
  const map = {};
  const rows = await Transaction.findAll({
    transaction: t,
    where: { userId },
    attributes: ["accountId", "type", [fn("SUM", col("amount")), "total"]],
    group: ["accountId", "type"],
    raw: true,
  });
  for (const r of rows) {
    const sign = r.type === "income" ? 1 : -1;
    map[r.accountId] = (map[r.accountId] || 0) + sign * Number(r.total);
  }
  const out = await Transfer.findAll({
    transaction: t,
    where: { userId },
    attributes: ["fromAccountId", [fn("SUM", col("fromAmount")), "total"]],
    group: ["fromAccountId"],
    raw: true,
  });
  for (const r of out) map[r.fromAccountId] = (map[r.fromAccountId] || 0) - Number(r.total);
  const inc = await Transfer.findAll({
    transaction: t,
    where: { userId },
    attributes: ["toAccountId", [fn("SUM", col("toAmount")), "total"]],
    group: ["toAccountId"],
    raw: true,
  });
  for (const r of inc) map[r.toAccountId] = (map[r.toAccountId] || 0) + Number(r.total);
  const deposits = await DepositOperation.findAll({
    transaction: t,
    include: [{ model: Deposit, as: "deposit", where: { userId }, attributes: [] }],
    where: { accountId: { [Op.ne]: null }, kind: Object.keys(ACCOUNT_MOVEMENTS) },
    attributes: ["accountId", "kind", [fn("SUM", col("DepositOperation.amount")), "total"]],
    group: ["DepositOperation.accountId", "DepositOperation.kind"],
    raw: true,
  });
  for (const row of deposits) {
    const { sign } = ACCOUNT_MOVEMENTS[row.kind];
    map[row.accountId] = (map[row.accountId] || 0) + sign * Number(row.total);
  }
  return map;
}

// Влияние операции на баланс счёта (со знаком)
const txEffect = (type, amount) => (type === "income" ? 1 : -1) * Number(amount);

// deltas: { [accountId]: изменение баланса }. Для счетов, где баланс уменьшается и
// овердрафт запрещён, итог не должен уходить в минус. Возвращает текст ошибки или null.
// t — транзакция БД (необязательно): тогда строки счетов блокируются до её завершения,
// и параллельные списания не обойдут проверку.
async function checkOverdraft(models, userId, deltas, t) {
  const ids = Object.keys(deltas).filter((id) => id !== "null" && deltas[id] < 0);
  if (ids.length === 0) return null;
  const accounts = await models.Account.findAll({
    where: { id: ids, userId },
    transaction: t,
    order: [["id", "ASC"]],
    ...(t ? { lock: t.LOCK.NO_KEY_UPDATE } : {}),
  });
  const restricted = accounts.filter((a) => a.type !== "credit");
  if (restricted.length === 0) return null;
  const mov = await movements(models, userId, t);
  for (const a of restricted) {
    const balance = Number(a.initialBalance) + (mov[a.id] || 0);
    if (round2(balance + deltas[a.id]) < 0) return OVERDRAFT_ERROR;
  }
  return null;
}

const addDelta = (deltas, accountId, value) => {
  if (accountId == null) return;
  deltas[accountId] = (deltas[accountId] || 0) + value;
};

// Все списания используют те же блокировки счетов до фиксации записи о движении.
function withAccountDebit(models, userId, deltas, write) {
  return models.sequelize.transaction(async (transaction) => {
    const error = await checkOverdraft(models, userId, deltas, transaction);
    if (error) return { error };
    return { result: await write(transaction) };
  });
}

module.exports = { movements, checkOverdraft, withAccountDebit, addDelta, txEffect, OVERDRAFT_ERROR };
