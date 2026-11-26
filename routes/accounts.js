const express = require("express");
const { fn, col, Op } = require("sequelize");
const models = require("../models");
const { Account, Transaction, Transfer } = models;
const authMiddleware = require("../middleware/auth");
const { getDefaultAccount } = require("../utils/defaultAccount");
const { CURRENCIES } = require("../utils/currencies");
const rateService = require("../utils/rateService");

const router = express.Router();
router.use(authMiddleware);

const TYPES = ["cash", "card", "savings"];
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);

// Баланс счёта = стартовый остаток + доходы − расходы по этому счёту
async function balances(userId) {
  const rows = await Transaction.findAll({
    where: { userId },
    attributes: ["accountId", "type", [fn("SUM", col("amount")), "total"]],
    group: ["accountId", "type"],
    raw: true,
  });
  const map = {};
  for (const r of rows) {
    const sign = r.type === "income" ? 1 : -1;
    map[r.accountId] = (map[r.accountId] || 0) + sign * Number(r.total);
  }

  // переводы: с одного счёта списывается, на другой зачисляется (в статистику не входят)
  const out = await Transfer.findAll({
    where: { userId },
    attributes: ["fromAccountId", [fn("SUM", col("fromAmount")), "total"]],
    group: ["fromAccountId"],
    raw: true,
  });
  for (const r of out) map[r.fromAccountId] = (map[r.fromAccountId] || 0) - Number(r.total);
  const inc = await Transfer.findAll({
    where: { userId },
    attributes: ["toAccountId", [fn("SUM", col("toAmount")), "total"]],
    group: ["toAccountId"],
    raw: true,
  });
  for (const r of inc) map[r.toAccountId] = (map[r.toAccountId] || 0) + Number(r.total);
  return map;
}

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
    if (!TYPES.includes(body.type)) return { error: "Тип счёта: cash, card или savings" };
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
    await account.update(parsed.value);
    const mov = await balances(req.user.id);
    res.json(serialize(account, mov[account.id] || 0));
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
    if (diff !== 0) {
      await Transaction.create({
        userId: req.user.id,
        accountId: account.id,
        currency: account.currency,
        type: diff > 0 ? "income" : "expense",
        amount: Math.abs(diff),
        category: "Корректировка баланса",
        description: "Корректировка баланса",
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
    await account.destroy();
    res.json({ message: "Счёт удалён" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;