const express = require("express");
const router = express.Router();
const models = require("../models");
const { Transaction, Category, Account, Deposit, DepositOperation } = models;
const { getDefaultAccount } = require("../utils/defaultAccount");
const rateService = require("../utils/rateService");
const { addBaseAmounts } = require("../utils/addBaseAmounts");
const { normalizeDate } = require("../utils/exchangeRates");
const { Op, fn, col, literal } = require("sequelize");
const authMiddleware = require("../middleware/auth");
const { withAccountDebit, checkOverdraft, addDelta, txEffect } = require("../utils/overdraft");
const { ACCOUNT_MOVEMENTS, settleDeposits } = require("../utils/deposits");
const { isSystemCategoryName } = require("../utils/systemCategories");

router.use(authMiddleware);

const READ_ONLY = "Эта операция создана в другом разделе и защищена от изменений.";
const SYSTEM_CATEGORY_ERROR = "Операции по вкладам, кредитам и копилкам создаются в соответствующих разделах. Выберите другую категорию.";

const pickEditable = (body) => {
  const result = {};
  for (const key of ["amount", "type", "category", "description", "date"]) {
    if (body[key] !== undefined) result[key] = body[key];
  }
  return result;
};

// Проверяет categoryId: категория должна принадлежать пользователю и совпадать по типу.
// Возвращает { categoryId, category } (category — название для текстового поля) или { error }.
async function resolveCategory(userId, type, rawId, legacyName) {
  const parent = { model: Category, as: "parent", attributes: ["name"] };
  if (rawId === undefined || rawId === null || rawId === "") {
    if (isSystemCategoryName(legacyName)) return { error: SYSTEM_CATEGORY_ERROR };
    if (typeof legacyName === "string" && legacyName.trim() && legacyName !== "Без категории") {
      const name = legacyName.trim().toLowerCase();
      const categories = await Category.findAll({
        where: { userId, type },
        attributes: ["name"],
        include: [{ ...parent, required: true }],
      });
      if (categories.some((category) => category.name.trim().toLowerCase() === name &&
        isSystemCategoryName(category.parent.name))) {
        return { error: SYSTEM_CATEGORY_ERROR };
      }
    }
    return rawId === undefined ? {} : { categoryId: null };
  }
  const cat = await Category.findOne({
    where: { id: Number(rawId) || 0, userId }, include: [parent],
  });
  if (!cat) return { error: "Категория не найдена" };
  if (type && cat.type !== type) {
    return { error: "Тип категории не совпадает с типом операции" };
  }
  if (isSystemCategoryName(cat.name) || isSystemCategoryName(cat.parent?.name)) {
    return { error: SYSTEM_CATEGORY_ERROR };
  }
  return { categoryId: cat.id, category: cat.name };
}

// Операции с полем baseAmount — суммой в основной валюте пользователя
async function withBase(userId, transactions) {
  const user = await models.User.findByPk(userId, { attributes: ["baseCurrency"] });
  const normalized = Array.isArray(transactions)
    ? transactions.map(serializeTransaction)
    : serializeTransaction(transactions);
  return addBaseAmounts(rateService, user?.baseCurrency || "BYN", normalized);
}

function serializeTransaction(transaction) {
  const data = transaction.toJSON();
  return { ...data, date: normalizeDate(data.date), readOnly: data.source !== "manual" };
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

async function depositHistory(userId, search) {
  await settleDeposits(userId);
  const operations = await DepositOperation.findAll({
    where: {
      accountId: { [Op.ne]: null },
      amount: { [Op.gt]: 0 },
      kind: Object.keys(ACCOUNT_MOVEMENTS),
    },
    include: [{ model: Deposit, as: "deposit", where: { userId }, attributes: ["name", "currency"] }],
    order: [["date", "DESC"], ["id", "DESC"]],
  });
  const query = search.toLowerCase();
  return operations.map((operation) => {
    const { label, sign } = ACCOUNT_MOVEMENTS[operation.kind];
    return {
      id: `deposit-${operation.id}`,
      type: "deposit",
      readOnly: true,
      direction: sign < 0 ? "out" : "in",
      category: "Вклады",
      description: `${label} «${operation.deposit.name}»`,
      currency: operation.deposit.currency,
      accountId: operation.accountId,
      amount: Number(operation.amount),
      date: normalizeDate(operation.date),
      createdAt: operation.createdAt,
    };
  }).filter((operation) => !query ||
    operation.description.toLowerCase().includes(query) || operation.category.toLowerCase().includes(query));
}

router.get("/", async (req, res) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const where = { userId: req.user.id };

    if (search) {
      const safe = search.replace(/[\\%_]/g, "\\$&");
      const pattern = `%${safe}%`;
      where[Op.or] = [
        { description: { [Op.iLike]: pattern } },
        { category: { [Op.iLike]: pattern } },
      ];
    }

    const [transactions, deposits] = await Promise.all([
      Transaction.findAll({ where, order: [["date", "DESC"], ["id", "DESC"]] }),
      depositHistory(req.user.id, search),
    ]);
    const movements = [...await withBase(req.user.id, transactions), ...deposits];
    movements.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") ||
      new Date(b.createdAt) - new Date(a.createdAt));
    res.json(movements);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.param("id", (req, res, next, id) => {
  if (!/^\d+$/.test(id) || Number(id) > 2_147_483_647) {
    return res.status(404).json({ error: "Транзакция не найдена" });
  }
  next();
});

router.get("/:id", async (req, res) => {
  try {
    const transaction = await Transaction.findOne({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!transaction) {
      return res.status(404).json({ error: "Транзакция не найдена" });
    }
    res.json(serializeTransaction(transaction));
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

    const resolved = await resolveCategory(req.user.id, type, categoryId, category);
    if (resolved.error) return res.status(400).json({ error: resolved.error });

    const acc = await resolveAccount(req.user.id, req.body.accountId);
    if (acc.error) return res.status(400).json({ error: acc.error });

    const deltas = {};
    addDelta(deltas, acc.account.id, txEffect(type, amount));
    const { error, result: newTransaction } = await withAccountDebit(models, req.user.id, deltas, (transaction) => Transaction.create({
      accountId: acc.account.id,
      currency: acc.account.currency,
      amount,
      type,
      category: resolved.category ?? category,
      categoryId: resolved.categoryId ?? null,
      description,
      date: date || new Date().toISOString().split("T")[0],
      userId: req.user.id, // берём из токена, а не из тела запроса
    }, { transaction }));
    if (error) return res.status(400).json({ error });

    res.status(201).json(await withBase(req.user.id, newTransaction));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function changeTransaction(req, change) {
  return models.sequelize.transaction(async (dbTransaction) => {
    const existing = await Transaction.findOne({
      where: { id: req.params.id, userId: req.user.id },
      lock: dbTransaction.LOCK.NO_KEY_UPDATE,
      transaction: dbTransaction,
    });
    if (!existing) return { status: 404, error: "Транзакция не найдена" };
    if (existing.source !== "manual") return { status: 409, error: READ_ONLY };
    return change(existing, dbTransaction);
  });
}

router.put("/:id", async (req, res) => {
  try {
    const result = await changeTransaction(req, async (existing, transaction) => {
      const changes = pickEditable(req.body);
      const resolved = await resolveCategory(req.user.id, changes.type ?? existing.type, req.body.categoryId, changes.category);
      if (resolved.error) return { status: 400, error: resolved.error };
      if ("categoryId" in resolved) changes.categoryId = resolved.categoryId;
      if (resolved.category !== undefined) changes.category = resolved.category;

      if (req.body.accountId !== undefined) {
        const acc = await resolveAccount(req.user.id, req.body.accountId);
        if (acc.error) return { status: 400, error: acc.error };
        changes.accountId = acc.account.id;
        changes.currency = acc.account.currency;
      }

      const deltas = {};
      addDelta(deltas, existing.accountId, -txEffect(existing.type, existing.amount));
      addDelta(
        deltas,
        changes.accountId ?? existing.accountId,
        txEffect(changes.type ?? existing.type, changes.amount ?? existing.amount),
      );
      const error = await checkOverdraft(models, req.user.id, deltas, transaction);
      if (error) return { status: 400, error };
      await existing.update(changes, { transaction });
      return { existing };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(await withBase(req.user.id, result.existing));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const result = await changeTransaction(req, async (existing, transaction) => {
      const deltas = {};
      addDelta(deltas, existing.accountId, -txEffect(existing.type, existing.amount));
      const error = await checkOverdraft(models, req.user.id, deltas, transaction);
      if (error) return { status: 400, error };
      await existing.destroy({ transaction });
      return {};
    });
    if (result.error) return res.status(result.status).json({ error: result.error });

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
