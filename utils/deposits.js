const { Op } = require("sequelize");
const models = require("../models");
const math = require("./depositMath");

const today = () => new Date().toISOString().slice(0, 10);
const MAX_BALANCE = 9_999_999_999.99; // Незачисленные проценты хранятся в DECIMAL(16, 6).
const KINDS = ["classic", "replenishable", "withdrawable", "savings"];
const PAYOUT_TYPES = ["capitalization", "monthly", "end"];
const ACCOUNT_MOVEMENTS = {
  open: { label: "Открытие вклада со счёта", sign: -1 },
  topup: { label: "Пополнение вклада", sign: -1 },
  withdraw: { label: "Вывод со вклада", sign: 1 },
  payout: { label: "Выплата процентов по вкладу", sign: 1 },
  close: { label: "Возврат остатка при закрытии вклада", sign: 1 },
};
const canTopUp = (deposit) => ["replenishable", "savings"].includes(deposit.kind);
const canWithdraw = (deposit) => ["withdrawable", "savings"].includes(deposit.kind);

function stateOf(deposit) {
  return {
    balance: Number(deposit.balance),
    accrued: Number(deposit.accrued),
    accrualDate: deposit.accrualDate,
    periodIndex: deposit.periodIndex,
    paidInterest: Number(deposit.paidInterest),
  };
}

function paramsOf(deposit) {
  return {
    startDate: deposit.startDate,
    termMonths: deposit.termMonths,
    annualRate: Number(deposit.annualRate),
    payoutType: deposit.payoutType,
  };
}

function fitsDeposit(state, params) {
  const projection = math.advance(state, math.addMonths(params.startDate, params.termMonths), params).state;
  return math.round2(projection.balance + Math.max(0, projection.accrued)) <= MAX_BALANCE &&
    math.round2(projection.paidInterest + projection.accrued) <= MAX_BALANCE;
}

function closingInterest(deposit, date) {
  const accrued = Number(deposit.accrued);
  const interest = date >= deposit.endDate
    ? math.round2(accrued)
    : math.earlyInterest(accrued, Number(deposit.annualRate));
  return Math.max(0, interest);
}

async function advanceDeposit(deposit, date, transaction) {
  const limit = date < deposit.endDate ? date : deposit.endDate;
  if (deposit.status !== "active" || deposit.accrualDate >= limit) return;
  const params = paramsOf(deposit);
  if (params.payoutType === "monthly" && !deposit.payoutAccountId) params.payoutType = "end";
  const { state, events } = math.advance(stateOf(deposit), limit, params);
  if (events.length) {
    await models.DepositOperation.bulkCreate(events.map(({ type, amount, date }) => ({
      depositId: deposit.id,
      kind: type,
      amount,
      date,
      accountId: type === "payout" ? deposit.payoutAccountId : null,
    })), { transaction });
  }
  await deposit.update(state, { transaction });
}

async function settleDeposits(userId, date = today()) {
  await models.sequelize.transaction(async (transaction) => {
    const list = await models.Deposit.findAll({
      where: {
        userId,
        status: "active",
        accrualDate: { [Op.and]: [{ [Op.lt]: date }, { [Op.lt]: models.sequelize.col("endDate") }] },
      },
      order: [["id", "ASC"]],
      lock: transaction.LOCK.NO_KEY_UPDATE,
      transaction,
    });
    for (const deposit of list) await advanceDeposit(deposit, date, transaction);
  });
}

function serializeDeposit(deposit, date) {
  const active = deposit.status === "active";
  const mature = date >= deposit.endDate;
  const state = stateOf(deposit);
  const earned = math.round2(state.paidInterest + state.accrued);
  return {
    id: deposit.id,
    name: deposit.name,
    currency: deposit.currency,
    kind: deposit.kind,
    revocable: deposit.revocable,
    initialAmount: Number(deposit.initialAmount),
    balance: state.balance,
    annualRate: Number(deposit.annualRate),
    termMonths: deposit.termMonths,
    startDate: deposit.startDate,
    endDate: deposit.endDate,
    payoutType: deposit.payoutType,
    payoutAccountId: deposit.payoutAccountId,
    status: deposit.status,
    closedAt: deposit.closedAt,
    earned,
    expected: active ? math.expectedProfit(state, paramsOf(deposit)) : earned,
    paidInterest: state.paidInterest,
    canTopUp: active && !mature && canTopUp(deposit),
    canWithdraw: active && !mature && canWithdraw(deposit) && state.balance > 0.01,
    canClose: active && (mature || deposit.revocable),
    closeAmount: active && (mature || deposit.revocable)
      ? math.round2(state.balance + closingInterest(deposit, date))
      : null,
    mature,
  };
}

module.exports = {
  ACCOUNT_MOVEMENTS,
  today, KINDS, PAYOUT_TYPES, canTopUp, canWithdraw, stateOf, paramsOf,
  fitsDeposit, closingInterest, advanceDeposit, settleDeposits, serializeDeposit,
};
