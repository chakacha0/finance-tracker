const express = require("express");
const { Op } = require("sequelize");
const models = require("../models");
const { Account, Deposit, DepositOperation, User, sequelize } = models;
const authMiddleware = require("../middleware/auth");
const { checkOverdraft } = require("../utils/overdraft");
const { CURRENCIES, DEFAULT_CURRENCY } = require("../utils/currencies");
const rateService = require("../utils/rateService");
const math = require("../utils/depositMath");
const {
  today, KINDS, PAYOUT_TYPES, canTopUp, canWithdraw, stateOf, paramsOf, fitsDeposit,
  closingInterest, advanceDeposit, settleDeposits, serializeDeposit,
} = require("../utils/deposits");

const router = express.Router();
router.use(authMiddleware);

class DepositError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function handle(action) {
  return async (req, res, next) => {
    try {
      await action(req, res);
    } catch (error) {
      if (error instanceof DepositError) return res.status(error.status).json({ error: error.message });
      next(error);
    }
  };
}

function validId(value) {
  const id = numberField(value);
  return Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? id : 0;
}

function depositName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > 60) throw new DepositError("Название должно содержать от 1 до 60 символов.");
  return name;
}

function numberField(value) {
  return typeof value === "number" || (typeof value === "string" && value.trim())
    ? Number(value)
    : NaN;
}

function depositAmount(value, { initial = false } = {}) {
  const raw = numberField(value);
  const amount = math.round2(raw);
  if (!(raw >= 0 && amount >= (initial ? 0 : 0.01) && amount <= 1e9)) {
    throw new DepositError(initial
      ? "Введите первоначальную сумму от 0 до 1 000 000 000."
      : "Введите сумму от 0,01 до 1 000 000 000.");
  }
  return amount;
}

async function findDeposit(userId, id, transaction) {
  const deposit = await Deposit.findOne({
    where: { userId, id: validId(id), status: { [Op.ne]: "archived" } },
    transaction,
    ...(transaction ? { lock: transaction.LOCK.NO_KEY_UPDATE } : {}),
  });
  if (!deposit) throw new DepositError("Вклад не найден.", 404);
  return deposit;
}

async function selectAccount(userId, id, transaction, currency) {
  const account = await Account.findOne({
    where: { userId, id: validId(id) },
    transaction,
    lock: transaction.LOCK.NO_KEY_UPDATE,
  });
  if (!account) throw new DepositError("Выберите свой счёт.");
  if (account.currency !== currency) {
    throw new DepositError(`Выберите счёт в валюте ${currency}.`);
  }
  return account;
}

async function ensureFunds(userId, account, amount, transaction) {
  const error = await checkOverdraft(models, userId, { [account.id]: -amount }, transaction);
  if (error) throw new DepositError(error, 409);
}

function record(deposit, kind, amount, date, accountId, transaction) {
  return DepositOperation.create({ depositId: deposit.id, kind, amount, date, accountId }, { transaction });
}

async function summarize(deposits, baseCurrency, date) {
  const totals = new Map();
  for (const { currency, earned, expected } of deposits) {
    const row = totals.get(currency) ?? { currency, earned: 0, expected: 0 };
    row.earned = math.round2(row.earned + earned);
    row.expected = math.round2(row.expected + expected);
    totals.set(currency, row);
  }
  const byCurrency = [...totals.values()];
  const foreign = byCurrency.filter((row) => row.currency !== baseCurrency && row.expected > 0);
  const base = totals.get(baseCurrency) ?? { earned: 0, expected: 0 };
  if (!foreign.length) {
    return { baseCurrency, earned: base.earned, expected: base.expected, byCurrency };
  }
  try {
    const [baseRate, ...rates] = await Promise.all(
      [baseCurrency, ...foreign.map((row) => row.currency)].map((currency) => rateService.getRate(currency, date)),
    );
    return {
      baseCurrency,
      earned: math.round2(foreign.reduce((sum, row, i) => sum + row.earned * rates[i] / baseRate, base.earned)),
      expected: math.round2(foreign.reduce((sum, row, i) => sum + row.expected * rates[i] / baseRate, base.expected)),
      byCurrency,
    };
  } catch {
    return { baseCurrency, earned: null, expected: null, byCurrency };
  }
}

router.get("/", handle(async (req, res) => {
  const userId = req.user.id;
  const date = today();
  await settleDeposits(userId, date);
  const [list, user] = await Promise.all([
    Deposit.findAll({ where: { userId, status: { [Op.ne]: "archived" } }, order: [["id", "DESC"]] }),
    User.findByPk(userId, { attributes: ["baseCurrency"] }),
  ]);
  const deposits = list.map((deposit) => serializeDeposit(deposit, date));
  res.json({ deposits, summary: await summarize(deposits, user?.baseCurrency || DEFAULT_CURRENCY, date) });
}));

router.get("/:id", handle(async (req, res) => {
  const date = today();
  const result = await sequelize.transaction(async (transaction) => {
    const deposit = await findDeposit(req.user.id, req.params.id, transaction);
    await advanceDeposit(deposit, date, transaction);
    const operations = await DepositOperation.findAll({
      where: { depositId: deposit.id },
      attributes: ["id", "kind", "date", "amount", "accountId"],
      order: [["date", "DESC"], ["id", "DESC"]],
      transaction,
    });
    return {
      deposit: serializeDeposit(deposit, date),
      operations: operations.map((entry) => ({ ...entry.toJSON(), amount: Number(entry.amount) })),
    };
  });
  res.json(result);
}));

router.post("/", handle(async (req, res) => {
  const body = req.body ?? {};
  const name = depositName(body.name);
  const { currency } = body;
  if (!CURRENCIES.includes(currency)) throw new DepositError("Выберите валюту вклада.");
  const amount = depositAmount(body.amount ?? 0, { initial: true });
  const annualRate = numberField(body.annualRate);
  const termMonths = numberField(body.termMonths);
  if (!(annualRate >= 0 && annualRate <= 100)) throw new DepositError("Ставка должна быть от 0 до 100% годовых.");
  if (!Number.isInteger(termMonths) || termMonths < 1 || termMonths > 120) {
    throw new DepositError("Укажите срок от 1 до 120 месяцев.");
  }
  if (!KINDS.includes(body.kind) || !PAYOUT_TYPES.includes(body.payoutType) ||
      typeof body.revocable !== "boolean") {
    throw new DepositError("Выберите тип вклада, способ выплаты и условия закрытия.");
  }
  const startDate = today();
  const params = { startDate, termMonths, annualRate: Math.round(annualRate * 1000) / 1000, payoutType: body.payoutType };
  const state = { balance: amount, accrualDate: startDate, accrued: 0, paidInterest: 0, periodIndex: 0 };
  if (!fitsDeposit(state, params)) throw new DepositError("Уменьшите сумму, срок или ставку вклада.");
  const userId = req.user.id;
  const deposit = await sequelize.transaction(async (transaction) => {
    const created = await Deposit.create({
      ...state, ...params, name, userId, kind: body.kind, revocable: body.revocable,
      currency, initialAmount: amount,
      endDate: math.addMonths(startDate, termMonths),
    }, { transaction });
    await record(created, "open", amount, startDate, null, transaction);
    return serializeDeposit(created, startDate);
  });
  res.status(201).json(deposit);
}));

router.patch("/:id", handle(async (req, res) => {
  const userId = req.user.id;
  const name = depositName(req.body?.name);
  const date = today();
  const result = await sequelize.transaction(async (transaction) => {
    const deposit = await findDeposit(userId, req.params.id, transaction);
    const changes = { name };
    if (req.body.payoutAccountId !== undefined) {
      if (deposit.status !== "active") throw new DepositError("Вклад уже закрыт.", 409);
      const account = await selectAccount(userId, req.body.payoutAccountId, transaction, deposit.currency);
      changes.payoutAccountId = account.id;
    }
    await advanceDeposit(deposit, date, transaction);
    await deposit.update(changes, { transaction });
    return serializeDeposit(deposit, date);
  });
  res.json(result);
}));

router.post("/:id/operations", handle(async (req, res) => {
  const body = req.body ?? {};
  const { kind } = body;
  if (!["topup", "withdraw", "close"].includes(kind)) throw new DepositError("Неизвестная операция по вкладу.");
  const amount = kind === "close" ? null : depositAmount(body.amount);
  const date = today();
  const userId = req.user.id;
  const result = await sequelize.transaction(async (transaction) => {
    const deposit = await findDeposit(userId, req.params.id, transaction);
    if (deposit.status !== "active") throw new DepositError("Вклад уже закрыт.", 409);
    const mature = deposit.endDate <= date;
    if (kind === "close") {
      if (!mature && !deposit.revocable) throw new DepositError("Вклад можно закрыть только по окончании срока.", 409);
    } else {
      if (mature) throw new DepositError("Срок вклада истёк. Закройте вклад и переведите остаток на счёт.", 409);
      if (kind === "topup" && !canTopUp(deposit)) throw new DepositError("Этот вклад нельзя пополнять.", 409);
      if (kind === "withdraw" && !canWithdraw(deposit)) throw new DepositError("Этот вклад не допускает частичного снятия.", 409);
    }
    const account = await selectAccount(userId, body.accountId, transaction, deposit.currency);
    await advanceDeposit(deposit, date, transaction);
    const state = stateOf(deposit);

    if (kind === "close") {
      const interest = closingInterest(deposit, date);
      if (interest > 0) await record(deposit, "payout", interest, date, account.id, transaction);
      await record(deposit, "close", state.balance, date, account.id, transaction);
      await deposit.update({
        status: "closed", closedAt: date, balance: 0, accrued: 0,
        paidInterest: math.round2(state.paidInterest + interest),
      }, { transaction });
    } else {
      const balance = math.round2(state.balance + (kind === "topup" ? amount : -amount));
      if (balance < 0) throw new DepositError("На вкладе недостаточно средств.", 409);
      if (kind === "withdraw" && balance === 0) {
        throw new DepositError("Для вывода всего остатка нужно закрыть вклад.", 409);
      }
      if (kind === "topup") {
        await ensureFunds(userId, account, amount, transaction);
        if (!fitsDeposit({ ...state, balance }, paramsOf(deposit))) {
          throw new DepositError("Такая сумма превышает лимит вклада.", 409);
        }
      }
      await record(deposit, kind, amount, date, account.id, transaction);
      await deposit.update({ balance }, { transaction });
    }
    return serializeDeposit(deposit, date);
  });
  res.json(result);
}));

router.delete("/:id", handle(async (req, res) => {
  await sequelize.transaction(async (transaction) => {
    const deposit = await findDeposit(req.user.id, req.params.id, transaction);
    if (deposit.status !== "closed") throw new DepositError("Сначала закройте вклад и переведите деньги на счёт.", 409);
    await deposit.update({ status: "archived" }, { transaction });
  });
  res.status(204).end();
}));

module.exports = router;
