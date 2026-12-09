const express = require("express");
const models = require("../models");
const { Transfer, Account } = models;
const { withAccountDebit, addDelta } = require("../utils/overdraft");
const authMiddleware = require("../middleware/auth");

const router = express.Router();
router.use(authMiddleware);

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const positive = (v) => Number.isFinite(v) && v > 0 && v <= 1e9;

const serialize = (t) => ({
  id: t.id,
  fromAccountId: t.fromAccountId,
  toAccountId: t.toAccountId,
  fromAmount: Number(t.fromAmount),
  toAmount: Number(t.toAmount),
  date: t.date,
  description: t.description || "",
});

router.get("/", async (req, res) => {
  try {
    const list = await Transfer.findAll({
      where: { userId: req.user.id },
      order: [["date", "DESC"], ["id", "DESC"]],
      limit: 100,
    });
    res.json(list.map(serialize));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Перевод между своими счетами. Для счетов в одной валюте достаточно fromAmount,
// для разных валют нужны обе суммы (toAmount — сколько фактически пришло).
router.post("/", async (req, res) => {
  try {
    const { fromAccountId, toAccountId } = req.body;
    if (Number(fromAccountId) === Number(toAccountId)) {
      return res.status(400).json({ error: "Выберите два разных счёта" });
    }
    const [from, to] = await Promise.all([
      Account.findOne({ where: { id: Number(fromAccountId) || 0, userId: req.user.id } }),
      Account.findOne({ where: { id: Number(toAccountId) || 0, userId: req.user.id } }),
    ]);
    if (!from || !to) return res.status(404).json({ error: "Счёт не найден" });

    const fromAmount = round2(Number(req.body.fromAmount));
    if (!positive(fromAmount)) return res.status(400).json({ error: "Введите сумму больше нуля" });

    let toAmount;
    if (from.currency === to.currency) {
      toAmount = fromAmount;
    } else {
      toAmount = round2(Number(req.body.toAmount));
      if (!positive(toAmount)) {
        return res.status(400).json({
          error: `Укажите, сколько придёт в ${to.currency}`,
        });
      }
    }

    const date = req.body.date || today();
    if (!isDate(date)) return res.status(400).json({ error: "Некорректная дата" });

    const description = String(req.body.description ?? "").trim().slice(0, 255) || null;
    const deltas = {};
    addDelta(deltas, from.id, -fromAmount);
    const { error, result: transfer } = await withAccountDebit(models, req.user.id, deltas, (transaction) => Transfer.create({
      userId: req.user.id,
      fromAccountId: from.id,
      toAccountId: to.id,
      fromAmount,
      toAmount,
      date,
      description,
    }, { transaction }));
    if (error) return res.status(400).json({ error });
    res.status(201).json(serialize(transfer));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const existing = await Transfer.findOne({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) return res.status(404).json({ error: "Перевод не найден" });

    const deltas = {};
    addDelta(deltas, existing.toAccountId, -Number(existing.toAmount));
    const { error } = await withAccountDebit(models, req.user.id, deltas, (transaction) => existing.destroy({ transaction }));
    if (error) return res.status(400).json({ error });
    res.json({ message: "Перевод удалён" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
