const express = require("express");
const { Op } = require("sequelize");
const { movements, checkOverdraft, addDelta } = require("../utils/overdraft");
const models = require("../models");
const { Account, Transaction, Transfer, Deposit, DepositOperation, sequelize } = models;
const authMiddleware = require("../middleware/auth");
const { getDefaultAccount } = require("../utils/defaultAccount");
const { CURRENCIES } = require("../utils/currencies");
const rateService = require("../utils/rateService");
const { settleDeposits } = require("../utils/deposits");

const router = express.Router();
router.use(authMiddleware);

const TYPES = ["cash", "card", "credit"];
const NEGATIVE_INITIAL_ERROR = "Отрицательный стартовый остаток доступен только для кредитной карты.";
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);

// Баланс счёта = стартовый остаток + доходы − расходы по этому счёту
// (переводы: с одного счёта списывается, на другой зачисляется)
const balances = (userId) => movements(models, userId);

const serialize = (a, movement = 0) => ({
  id: a.id,
  name: a.name,
  type: a.type,
  currency: a.currency,
  initialBalance: Number(a.initialBalance),
  balance: round2(Number(a.initialBalance) + movement),
});

// Разбор полей. partial=true — для PUT (валюту менять нельзя)
function parse(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.name !== undefined) {
    const name = String(body.name ?? "").trim();
    if (name.length < 1 || name.length > 60) return { error: "Название от 1 до 60 символов" };
    out.name = name;
  }
  if (!partial || body.type !== undefined) {
    if (!TYPES.includes(body.type)) return { error: "Выберите наличные, карту или кредитную карту." };
    out.type = body.type;
  }
  if (!partial) {
    if (!CURRENCIES.includes(body.currency)) {
      return { error: `Допустимые валюты: ${CURRENCIES.join(", ")}` };
    }
    out.currency = body.currency;
  }
  if (!partial || body.initialBalance !== undefined) {
    const v = body.initialBalance === "" || body.initialBalance == null ? 0 : Number(body.initialBalance);
    if (!Number.isFinite(v) || Math.abs(v) > 1e9) return { error: "Некорректный стартовый остаток" };
    out.initialBalance = round2(v);
  }
  return { value: out };
}

router.get("/", async (req, res) => {
  try {
    await getDefaultAccount(models, req.user.id); // у каждого пользователя есть хотя бы один счёт
    await settleDeposits(req.user.id);
    const [accounts, mov] = await Promise.all([
      Account.findAll({ where: { userId: req.user.id }, order: [["id", "ASC"]] }),
      balances(req.user.id),
    ]);
    res.json(accounts.map((a) => serialize(a, mov[a.id] || 0)));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Общий баланс: каждый счёт пересчитывается в основную валюту по сегодняшнему курсу
router.get("/summary", async (req, res) => {
  try {
    await getDefaultAccount(models, req.user.id);
    await settleDeposits(req.user.id);
    const [user, accounts, mov] = await Promise.all([
      models.User.findByPk(req.user.id, { attributes: ["baseCurrency"] }),
      Account.findAll({ where: { userId: req.user.id }, order: [["id", "ASC"]] }),
      balances(req.user.id),
    ]);
    const base = user?.baseCurrency || "BYN";

    let total = 0;
    let incomplete = false;
    const list = [];
    for (const a of accounts) {
      const balance = round2(Number(a.initialBalance) + (mov[a.id] || 0));
      let balanceBase = null;
      try {
        balanceBase =
          a.currency === base
            ? balance // та же валюта — пересчёт не нужен
            : await rateService.convert(balance, a.currency, base);
        total += balanceBase;
      } catch (err) {
        console.error(`[rates] счёт ${a.id} (${a.currency}→${base}): ${err.message}`);
        incomplete = true; // курса нет — счёт в общую сумму не входит
      }
      list.push({ id: a.id, balance, currency: a.currency, balanceBase });
    }
    res.json({ baseCurrency: base, total: round2(total), incomplete, accounts: list });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/", async (req, res) => {
  try {
    const parsed = parse(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    if (parsed.value.type !== "credit" && parsed.value.initialBalance < 0) {
      return res.status(400).json({ error: NEGATIVE_INITIAL_ERROR });
    }
    const account = await Account.create({ userId: req.user.id, ...parsed.value });
    res.status(201).json(serialize(account));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const account = await Account.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!account) return res.status(404).json({ error: "Счёт не найден" });
    const parsed = parse(req.body, { partial: true });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const mov = await balances(req.user.id);
    const movement = mov[account.id] || 0;
    const initialBalance = Number(account.initialBalance);
    const type = parsed.value.type ?? account.type;
    const newInitial = parsed.value.initialBalance ?? initialBalance;
    const newBalance = round2(newInitial + movement);
    if (account.type !== "credit" && type === "credit" && round2(initialBalance + movement) < 0) {
      return res.status(400).json({ error: "Выбрать кредитную карту можно, когда текущий баланс не ниже нуля." });
    }
    if (type !== "credit") {
      if (account.type === "credit" && newBalance < 0) {
        return res.status(400).json({ error: "Погасите отрицательный баланс перед сменой типа счёта." });
      }
      if (newInitial < 0 && (newInitial !== initialBalance || account.type === "credit")) {
        return res.status(400).json({ error: NEGATIVE_INITIAL_ERROR });
      }
      if (newInitial < initialBalance && newBalance < 0) {
        return res
          .status(400)
          .json({ error: "Недостаточно средств. Для этого счёта нельзя уходить в минус." });
      }
    }
    await account.update(parsed.value);
    res.json(serialize(account, movement));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Корректировка: приводит баланс к фактическому, создавая операцию на разницу
router.post("/:id/adjust", async (req, res) => {
  try {
    const target = Number(req.body.balance);
    if (!Number.isFinite(target) || Math.abs(target) > 1e9) {
      return res.status(400).json({ error: "Введите корректный баланс" });
    }
    const account = await Account.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!account) return res.status(404).json({ error: "Счёт не найден" });

    const mov = await balances(req.user.id);
    const current = round2(Number(account.initialBalance) + (mov[account.id] || 0));
    const diff = round2(target - current);
    if (diff < 0) {
      const deltas = {};
      addDelta(deltas, account.id, diff);
      const overdraftError = await checkOverdraft(models, req.user.id, deltas);
      if (overdraftError) return res.status(400).json({ error: overdraftError });
    }
    if (diff !== 0) {
      await Transaction.create({
        userId: req.user.id,
        accountId: account.id,
        currency: account.currency,
        type: diff > 0 ? "income" : "expense",
        amount: Math.abs(diff),
        category: "Корректировка баланса",
        description: "Корректировка баланса",
        source: "adjustment",
        date: today(),
      });
    }
    res.json(serialize(account, (mov[account.id] || 0) + diff));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const account = await Account.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!account) return res.status(404).json({ error: "Счёт не найден" });

    const count = await Account.count({ where: { userId: req.user.id } });
    if (count <= 1) return res.status(409).json({ error: "Нельзя удалить единственный счёт" });

    const moved = await Transfer.count({
      where: { [Op.or]: [{ fromAccountId: account.id }, { toAccountId: account.id }] },
    });
    if (moved > 0) {
      return res.status(409).json({
        error: `По счёту есть переводы (${moved}). Сначала удалите их`,
      });
    }

    const used = await Transaction.count({ where: { accountId: account.id } });
    if (used > 0) {
      return res.status(409).json({
        error: `На счёте есть операции (${used}). Сначала перенесите или удалите их`,
      });
    }
    const problem = await sequelize.transaction(async (transaction) => {
      const { id: userId } = req.user;
      const locked = await Account.findOne({
        where: { id: account.id, userId }, transaction, lock: transaction.LOCK.UPDATE,
      });
      if (!locked) return "Счёт уже удалён.";
      const linked = await DepositOperation.findOne({ where: { accountId: locked.id }, transaction });
      if (linked) return "На счёте есть операции по вкладам.";
      const payout = await Deposit.findOne({
        where: { userId, status: "active", payoutAccountId: locked.id }, transaction,
      });
      if (payout) return "Сначала укажите другой счёт для выплаты по вкладу.";

      await locked.destroy({ transaction });
    });
    if (problem) return res.status(409).json({ error: problem });
    res.json({ message: "Счёт удалён" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
