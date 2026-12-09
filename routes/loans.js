const express = require("express");
const models = require("../models");
const { sequelize, Loan, LoanPayment, Transaction, Category } = models;
const { pickAccount, AccountError } = require("../utils/pickAccount");
const { checkOverdraft, addDelta } = require("../utils/overdraft");
const { CURRENCIES } = require("../utils/currencies");
const rateService = require("../utils/rateService");
const authMiddleware = require("../middleware/auth");
const { ensureSubcategory } = require("../utils/ensureCategory");
const math = require("../utils/loanMath");

const router = express.Router();
router.use(authMiddleware);

const LOANS_CATEGORY = "Кредиты";
const today = () => new Date().toISOString().slice(0, 10);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/* ---------- вспомогательное ---------- */

// состояние кредита в виде, который понимает loanMath
const toState = (loan) => ({
  balance: Number(loan.balance),
  annualRate: Number(loan.annualRate),
  remainingMonths: loan.remainingMonths,
  annuityAmount: loan.annuityAmount == null ? null : Number(loan.annuityAmount),
  paymentType: loan.paymentType,
  nextDueDate: loan.nextDueDate,
  paymentDay: loan.paymentDay,
});

// Напоминание: closed | overdue | due | soon | ok
function reminder(loan) {
  if (loan.status === "closed" || !loan.nextDueDate) return { state: "closed", days: 0 };
  const sinceDue = math.daysBetween(loan.nextDueDate, today()); // >0 — дата платежа прошла
  if (sinceDue > loan.graceDays) return { state: "overdue", days: sinceDue - loan.graceDays };
  if (sinceDue >= 0) return { state: "due", days: loan.graceDays - sinceDue }; // дней льготы осталось
  const left = -sinceDue;
  return { state: left <= 3 ? "soon" : "ok", days: left };
}

function serialize(loan) {
  const closed = loan.status === "closed";
  const schedule = closed ? [] : math.buildSchedule(toState(loan));
  const sum = math.summarize(schedule);
  const principal = Number(loan.principal);
  const balance = Number(loan.balance);
  return {
    id: loan.id,
    name: loan.name,
    currency: loan.currency,
    principal,
    annualRate: Number(loan.annualRate),
    termMonths: loan.termMonths,
    paymentType: loan.paymentType,
    startDate: loan.startDate,
    paymentDay: loan.paymentDay,
    graceDays: loan.graceDays,
    balance,
    remainingMonths: loan.remainingMonths,
    nextDueDate: loan.nextDueDate,
    status: loan.status,
    nextPayment: schedule[0] ? schedule[0].payment : 0,
    endDate: sum.endDate,
    interestLeft: sum.interest, // сколько ещё процентов заплатим при текущем графике
    paidPercent: principal ? Math.round(((principal - balance) / principal) * 100) : 100,
    reminder: reminder(loan),
  };
}

const serializePayment = (p) => ({
  id: p.id,
  date: p.date,
  amount: Number(p.amount),
  interestPart: Number(p.interestPart),
  principalPart: Number(p.principalPart),
  kind: p.kind,
  extraMode: p.extraMode,
  balanceAfter: Number(p.balanceAfter),
});

// Разбор и проверка полей кредита. Возвращает { value } или { error }
function parseLoanInput(body, { needName = true } = {}) {
  const name = String(body.name ?? "").trim();
  if (needName && (name.length < 1 || name.length > 60)) {
    return { error: "Название от 1 до 60 символов" };
  }
  const principal = Number(body.principal);
  if (!Number.isFinite(principal) || math.round2(principal) < 0.01 || principal > 1e9) {
    return { error: "Сумма кредита должна быть больше нуля" };
  }
  const annualRate = Number(body.annualRate);
  if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 100) {
    return { error: "Ставка должна быть от 0 до 100% годовых" };
  }
  const termMonths = Number(body.termMonths);
  if (!Number.isInteger(termMonths) || termMonths < 1 || termMonths > 600) {
    return { error: "Срок — целое число месяцев от 1 до 600" };
  }
  const paymentType = body.paymentType;
  if (!["annuity", "diff"].includes(paymentType)) {
    return { error: "Тип платежа: annuity или diff" };
  }
  const paymentDay = Number(body.paymentDay ?? 1);
  if (!Number.isInteger(paymentDay) || paymentDay < 1 || paymentDay > 31) {
    return { error: "День платежа — от 1 до 31" };
  }
  const graceDays = Number(body.graceDays ?? 0);
  if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 30) {
    return { error: "Льготных дней — от 0 до 30" };
  }
  const currency = body.currency || "BYN";
  if (!CURRENCIES.includes(currency)) {
    return { error: `Допустимые валюты: ${CURRENCIES.join(", ")}` };
  }
  const startDate = body.startDate || today();
  if (!isDate(startDate)) return { error: "Некорректная дата оформления" };

  return {
    value: {
      name,
      currency,
      principal: math.round2(principal),
      annualRate: Math.round(annualRate * 1000) / 1000,
      termMonths,
      paymentType,
      paymentDay,
      graceDays,
      startDate,
    },
  };
}

// Операция-расход «Кредиты → <название>» для внесённого платежа
async function createExpense(userId, loan, account, amount, description, t) {
  const deltas = {};
  addDelta(deltas, account.id, -Number(amount));
  const overdraftError = await checkOverdraft(models, userId, deltas, t);
  if (overdraftError) throw new AccountError(overdraftError);

  const sub = await ensureSubcategory(Category, userId, LOANS_CATEGORY, loan.name, t);
  await Transaction.create(
    {
      userId,
      type: "expense",
      source: "loan",
      amount,
      category: loan.name,
      categoryId: sub.id,
      accountId: account.id,
      currency: account.currency,
      description,
      date: today(),
    },
    { transaction: t },
  );
}

const findOwned = (id, userId, options = {}) =>
  Loan.findOne({ where: { id, userId }, ...options });

/* ---------- роуты ---------- */

// Список + сводка (суммы сводки пересчитываются в основную валюту пользователя)
router.get("/", async (req, res) => {
  try {
    const [loans, user] = await Promise.all([
      Loan.findAll({ where: { userId: req.user.id }, order: [["id", "DESC"]] }),
      models.User.findByPk(req.user.id, { attributes: ["baseCurrency"] }),
    ]);
    const base = user?.baseCurrency || "BYN";
    const list = loans.map(serialize);
    const active = list.filter((l) => l.status === "active");
    const month = today().slice(0, 7);

    let incomplete = false;
    const toBase = async (amount, currency) => {
      if (currency === base) return amount;
      try {
        return await rateService.convert(amount, currency, base);
      } catch (err) {
        console.error(`[rates] кредиты ${currency}→${base}: ${err.message}`);
        incomplete = true;
        return 0;
      }
    };

    let totalDebt = 0;
    let monthlyTotal = 0;
    let dueThisMonth = 0;
    for (const l of active) {
      totalDebt += await toBase(l.balance, l.currency);
      monthlyTotal += await toBase(l.nextPayment, l.currency);
      if (l.nextDueDate && l.nextDueDate.startsWith(month)) {
        dueThisMonth += await toBase(l.nextPayment, l.currency);
      }
    }

    const nearest = active
      .filter((l) => l.nextDueDate)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))[0];

    const summary = {
      baseCurrency: base,
      incomplete,
      activeCount: active.length,
      closedCount: list.length - active.length,
      totalDebt: math.round2(totalDebt),
      monthlyTotal: math.round2(monthlyTotal),
      dueThisMonth: math.round2(dueThisMonth),
      overdueCount: active.filter((l) => l.reminder.state === "overdue").length,
      nearest: nearest
        ? {
            id: nearest.id,
            name: nearest.name,
            date: nearest.nextDueDate,
            amount: nearest.nextPayment,
            currency: nearest.currency,
          }
        : null,
    };
    res.json({ loans: list, summary });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Калькулятор: ничего не сохраняет
router.post("/calc", (req, res) => {
  const parsed = parseLoanInput(req.body, { needName: false });
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const v = parsed.value;
  const state = {
    balance: v.principal,
    annualRate: v.annualRate,
    remainingMonths: v.termMonths,
    paymentType: v.paymentType,
    paymentDay: v.paymentDay,
    nextDueDate: math.firstPaymentDate(v.startDate, v.paymentDay),
  };
  const schedule = math.buildSchedule(state);
  const sum = math.summarize(schedule);
  res.json({
    firstPayment: schedule[0]?.payment ?? 0,
    lastPayment: schedule[schedule.length - 1]?.payment ?? 0,
    overpayment: sum.interest,
    total: sum.total,
    endDate: sum.endDate,
    schedule,
  });
});

router.post("/", async (req, res) => {
  try {
    const parsed = parseLoanInput(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const v = parsed.value;

    const loan = await Loan.create({
      userId: req.user.id,
      ...v,
      balance: v.principal,
      remainingMonths: v.termMonths,
      annuityAmount: v.paymentType === "annuity"
        ? math.annuityPayment(v.principal, math.monthlyRate(v.annualRate), v.termMonths)
        : null,
      nextDueDate: math.firstPaymentDate(v.startDate, v.paymentDay),
      status: "active",
    });
    res.status(201).json(serialize(loan));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Детали: кредит + график + история
router.get("/:id", async (req, res) => {
  try {
    const loan = await findOwned(req.params.id, req.user.id);
    if (!loan) return res.status(404).json({ error: "Кредит не найден" });
    const payments = await LoanPayment.findAll({
      where: { loanId: loan.id },
      order: [["id", "DESC"]],
    });
    const schedule =
      loan.status === "closed" ? [] : math.buildSchedule(toState(loan));
    res.json({
      loan: serialize(loan),
      schedule,
      payments: payments.map(serializePayment),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Регулярный платёж по графику
router.post("/:id/pay", async (req, res) => {
  try {
    const result = await sequelize.transaction(async (t) => {
      const loan = await findOwned(req.params.id, req.user.id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!loan) return { status: 404, error: "Кредит не найден" };
      if (loan.status === "closed") return { status: 400, error: "Кредит уже погашен" };

      const state = toState(loan);
      const row = math.nextPayment(state);
      if (!row) return { status: 400, error: "Платить нечего" };
      const account = await pickAccount(models, req.user.id, loan.currency, req.body.accountId, t);

      const balance = math.round2(Number(loan.balance) - row.principal);
      const remaining = loan.remainingMonths - 1;
      const closed = balance <= 0 || remaining <= 0;

      await LoanPayment.create(
        {
          loanId: loan.id,
          date: today(),
          amount: row.payment,
          interestPart: row.interest,
          principalPart: row.principal,
          kind: "regular",
          balanceAfter: closed ? 0 : balance,
        },
        { transaction: t },
      );
      await loan.update(
        closed
          ? { balance: 0, remainingMonths: 0, nextDueDate: null, status: "closed" }
          : {
              balance,
              remainingMonths: remaining,
              annuityAmount: math.fixedParams(state).payment ?? null,
              nextDueDate: math.addMonths(loan.nextDueDate, 1, loan.paymentDay),
            },
        { transaction: t },
      );
      await createExpense(
        req.user.id,
        loan,
        account,
        row.payment,
        `Платёж по кредиту «${loan.name}»`,
        t,
      );
      return { loan };
    });

    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(serialize(result.loan));
  } catch (err) {
    if (err instanceof AccountError) return res.status(400).json({ error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// Досрочное погашение: { amount, mode: "shorten" | "reduce" }
router.post("/:id/extra", async (req, res) => {
  try {
    const amount = math.round2(Number(req.body.amount));
    const mode = req.body.mode || "shorten";
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: "Введите сумму больше нуля" });
    }
    if (!["shorten", "reduce"].includes(mode)) {
      return res.status(400).json({ error: "Режим: shorten или reduce" });
    }

    const result = await sequelize.transaction(async (t) => {
      const loan = await findOwned(req.params.id, req.user.id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!loan) return { status: 404, error: "Кредит не найден" };
      if (loan.status === "closed") return { status: 400, error: "Кредит уже погашен" };
      if (amount > Number(loan.balance)) {
        return { status: 400, error: "Сумма больше остатка долга" };
      }
      const account = await pickAccount(models, req.user.id, loan.currency, req.body.accountId, t);

      const next = math.applyExtra(toState(loan), amount, mode);
      const closed = next.balance <= 0;

      await LoanPayment.create(
        {
          loanId: loan.id,
          date: today(),
          amount,
          interestPart: 0,
          principalPart: amount,
          kind: "extra",
          extraMode: closed ? null : mode,
          balanceAfter: next.balance,
        },
        { transaction: t },
      );
      await loan.update(
        closed
          ? { balance: 0, remainingMonths: 0, nextDueDate: null, status: "closed" }
          : next,
        { transaction: t },
      );
      await createExpense(
        req.user.id,
        loan,
        account,
        amount,
        `Досрочное погашение кредита «${loan.name}»`,
        t,
      );
      return { loan };
    });

    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(serialize(result.loan));
  } catch (err) {
    if (err instanceof AccountError) return res.status(400).json({ error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// «А что если»: { oneTime, extraMonthly, mode } — ничего не сохраняет
router.post("/:id/simulate", async (req, res) => {
  try {
    const loan = await findOwned(req.params.id, req.user.id);
    if (!loan) return res.status(404).json({ error: "Кредит не найден" });
    if (loan.status === "closed") return res.status(400).json({ error: "Кредит уже погашен" });

    const oneTime = Math.max(0, Number(req.body.oneTime) || 0);
    const extraMonthly = Math.max(0, Number(req.body.extraMonthly) || 0);
    const mode = req.body.mode === "reduce" ? "reduce" : "shorten";
    if (oneTime > Number(loan.balance) || extraMonthly > 1e9) {
      return res.status(400).json({ error: "Слишком большая сумма" });
    }
    res.json(math.simulate(toState(loan), { oneTime, extraMonthly, mode }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const deleted = await Loan.destroy({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!deleted) return res.status(404).json({ error: "Кредит не найден" });
    res.json({ message: "Кредит удалён" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
