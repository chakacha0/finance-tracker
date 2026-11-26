const express = require("express");
const authMiddleware = require("../middleware/auth");
const { CURRENCIES } = require("../utils/currencies");
const { RateError } = require("../utils/exchangeRates");
const service = require("../utils/rateService");

const router = express.Router();
router.use(authMiddleware);

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

const handle = (res, err) => {
  if (err instanceof RateError) return res.status(503).json({ error: err.message });
  console.error(err);
  return res.status(500).json({ error: "Внутренняя ошибка сервера" });
};

// Курсы всех валют к BYN на дату: GET /rates?date=2026-11-17
router.get("/", async (req, res) => {
  try {
    const date = req.query.date;
    if (date && !isDate(date)) return res.status(400).json({ error: "Некорректная дата" });
    const rates = {};
    for (const code of CURRENCIES) rates[code] = await service.getRate(code, date);
    res.json({ base: "BYN", date: date || new Date().toISOString().slice(0, 10), rates });
  } catch (err) {
    handle(res, err);
  }
});

// Пересчёт: GET /rates/convert?amount=100&from=USD&to=BYN&date=2026-11-17
router.get("/convert", async (req, res) => {
  try {
    const { from, to, date } = req.query;
    const amount = Number(req.query.amount);
    if (!Number.isFinite(amount)) return res.status(400).json({ error: "Некорректная сумма" });
    if (!CURRENCIES.includes(from) || !CURRENCIES.includes(to)) {
      return res.status(400).json({ error: `Допустимые валюты: ${CURRENCIES.join(", ")}` });
    }
    if (date && !isDate(date)) return res.status(400).json({ error: "Некорректная дата" });

    const result = await service.convert(amount, from, to, date);
    res.json({ amount, from, to, date: date || new Date().toISOString().slice(0, 10), result });
  } catch (err) {
    handle(res, err);
  }
});

module.exports = router;