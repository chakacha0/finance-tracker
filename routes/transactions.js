const express = require("express");
const router = express.Router();
const models = require("../models");
const { Transaction, Category, Account } = models;
const { getDefaultAccount } = require("../utils/defaultAccount");
const rateService = require("../utils/rateService");
const { addBaseAmounts } = require("../utils/addBaseAmounts");
const { Op, fn, col, literal } = require("sequelize");
const authMiddleware = require("../middleware/auth");

// Все роуты ниже доступны только с токеном, и работают только с данными владельца
router.use(authMiddleware);

// поля, которые можно менять через PUT (userId и id менять нельзя)
const pickEditable = (body) => {
  const result = {};
  for (const key of ["amount", "type", "category", "description", "date"]) {
    if (body[key] !== undefined) result[key] = body[key];
  }
  return result;
};

// Проверяет categoryId: категория должна принадлежать пользователю и совпадать по типу.
// Возвращает { categoryId, category } (category — название для текстового поля) или { error }.
async function resolveCategory(userId, type, rawId) {
  if (rawId === undefined) return {}; // не передан — не трогаем
  if (rawId === null || rawId === "") return { categoryId: null };
  const cat = await Category.findOne({ where: { id: Number(rawId) || 0, userId } });
  if (!cat) return { error: "Категория не найдена" };
  if (type && cat.type !== type) {
    return { error: "Тип категории не совпадает с типом операции" };
  }
  return { categoryId: cat.id, category: cat.name };
}

// Операции с полем baseAmount — суммой в основной валюте пользователя
async function withBase(userId, transactions) {
  const user = await models.User.findByPk(userId, { attributes: ["baseCurrency"] });
  return addBaseAmounts(rateService, user?.baseCurrency || "BYN", transactions);
}

// Счёт операции: должен принадлежать пользователю. Без accountId берём счёт по умолчанию.
async function resolveAccount(userId, rawId) {
  if (rawId === undefined || rawId === null || rawId === "") {
    return { account: await getDefaultAccount(models, userId) };
  }
  const account = await Account.findOne({ where: { id: Number(rawId) || 0, userId } });
  if (!account) return { error: "Счёт не найден" };
  return { account };
}

router.get("/", async (req, res) => {
  try {
    const { search } = req.query;
    const where = { userId: req.user.id };

    if (search && search.trim()) {
      const safe = search.trim().replace(/[\\%_]/g, "\\$&");
      const pattern = `%${safe}%`;
      where[Op.or] = [
        { description: { [Op.iLike]: pattern } },
        { category: { [Op.iLike]: pattern } },
      ];
    }

    const transactions = await Transaction.findAll({
      where,
      order: [
        ["date", "DESC"],
        ["id", "DESC"],
      ],
    });
    res.json(await withBase(req.user.id, transactions));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const transaction = await Transaction.findOne({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!transaction) {
      return res.status(404).json({ error: "Транзакция не найдена" });
    }
    res.json(transaction);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/", async (req, res) => {
  try {
    const { amount, type, category, description, date, categoryId } = req.body;

    if (!amount || !type) {
      return res
        .status(400)
        .json({ error: "Поля 'amount' и 'type' обязательны" });
    }

    const resolved = await resolveCategory(req.user.id, type, categoryId);
    if (resolved.error) return res.status(400).json({ error: resolved.error });

    const acc = await resolveAccount(req.user.id, req.body.accountId);
    if (acc.error) return res.status(400).json({ error: acc.error });

    const newTransaction = await Transaction.create({
      accountId: acc.account.id,
      currency: acc.account.currency,
      amount,
      type,
      category: resolved.category ?? category,
      categoryId: resolved.categoryId ?? null,
      description,
      date: date || new Date().toISOString().split("T")[0],
      userId: req.user.id, // берём из токена, а не из тела запроса
    });

    res.status(201).json(await withBase(req.user.id, newTransaction));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const transaction = await Transaction.findOne({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!transaction) {
      return res.status(404).json({ error: "Нечего обновлять, ID не найден" });
    }

    const changes = pickEditable(req.body);
    const resolved = await resolveCategory(
      req.user.id,
      changes.type ?? transaction.type,
      req.body.categoryId,
    );
    if (resolved.error) return res.status(400).json({ error: resolved.error });
    if ("categoryId" in resolved) changes.categoryId = resolved.categoryId;
    if (resolved.category !== undefined) changes.category = resolved.category;

    if (req.body.accountId !== undefined) {
      const acc = await resolveAccount(req.user.id, req.body.accountId);
      if (acc.error) return res.status(400).json({ error: acc.error });
      changes.accountId = acc.account.id;
      changes.currency = acc.account.currency;
    }

    await transaction.update(changes);
    res.json(await withBase(req.user.id, transaction));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const deleted = await Transaction.destroy({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!deleted) {
      return res
        .status(404)
        .json({ error: "Транзакция не найдена, удалять нечего" });
    }

    res.json({ message: "Транзакция удалена успешно" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/stats/balance", async (req, res) => {
  try {
    const result = await Transaction.findAll({
      where: { userId: req.user.id },
      attributes: [
        [
          fn(
            "SUM",
            literal(`CASE WHEN type = 'income' THEN amount ELSE 0 END`),
          ),
          "totalIncome",
        ],
        [
          fn(
            "SUM",
            literal(`CASE WHEN type = 'expense' THEN amount ELSE 0 END`),
          ),
          "totalExpense",
        ],
      ],
      raw: true,
    });

    const totalIncome = parseFloat(result[0].totalIncome) || 0;
    const totalExpense = parseFloat(result[0].totalExpense) || 0;

    res.json({
      totalIncome,
      totalExpense,
      balance: totalIncome - totalExpense,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/stats/by-category", async (req, res) => {
  try {
    const stats = await Transaction.findAll({
      where: { userId: req.user.id },
      attributes: [
        "category",
        "type",
        [fn("SUM", col("amount")), "total"],
        [fn("COUNT", col("id")), "count"],
      ],
      group: ["category", "type"],
      order: [[literal("total"), "DESC"]],
      raw: true,
    });

    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/stats/monthly", async (req, res) => {
  try {
    const stats = await Transaction.findAll({
      where: { userId: req.user.id },
      attributes: [
        [fn("to_char", col("date"), "YYYY-MM"), "month"],
        "type",
        [fn("SUM", col("amount")), "total"],
      ],
      group: [literal("month"), "type"],
      order: [[literal("month"), "ASC"]],
      raw: true,
    });

    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;