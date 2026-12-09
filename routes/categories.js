const express = require("express");
const { Op, fn, col, where: sqWhere } = require("sequelize");
const { Category } = require("../models");
const authMiddleware = require("../middleware/auth");
const { isSystemCategoryName } = require("../utils/systemCategories");

const router = express.Router();
router.use(authMiddleware);

const TYPES = ["income", "expense"];

const serialize = (c) => ({
  id: c.id,
  name: c.name,
  type: c.type,
  parentId: c.parentId,
  budget: c.budget == null ? null : Number(c.budget),
});

// Бюджет из тела запроса: undefined = не передан, null = убрать, число = задать, false = ошибка
function parseBudget(raw) {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 1e9) return false;
  return Math.round(n * 100) / 100;
}

// Есть ли у пользователя категория с таким названием на том же уровне (без учёта регистра)
const nameTaken = ({ userId, type, parentId, name, exceptId }) =>
  Category.findOne({
    where: {
      userId,
      type,
      parentId: parentId ?? null,
      ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}),
      [Op.and]: [sqWhere(fn("lower", col("name")), name.toLowerCase())],
    },
  });

// Стандартный набор: основная категория -> подкатегории
const DEFAULTS = {
  expense: {
    Продукты: [],
    Транспорт: ["Общественный транспорт", "Такси", "Топливо"],
    "Жильё и коммунальные": [],
    Здоровье: [],
    Одежда: [],
    Развлечения: ["Кино и концерты", "Игры"],
    Образование: [],
    Прочее: [],
  },
  income: {
    Зарплата: [],
    Стипендия: [],
    Подработка: [],
    Подарки: [],
    Прочее: [],
  },
};

/* ---------- список (плоский, дерево собирает клиент) ---------- */
router.get("/", async (req, res) => {
  try {
    const where = { userId: req.user.id };
    if (TYPES.includes(req.query.type)) where.type = req.query.type;
    const list = await Category.findAll({
      where,
      order: [
        ["name", "ASC"],
        ["id", "ASC"],
      ],
    });
    const names = new Map(list.map((category) => [category.id, category.name]));
    res.json(list.map((category) => ({
      ...serialize(category),
      manualAllowed: !isSystemCategoryName(category.name) &&
        !isSystemCategoryName(names.get(category.parentId)),
    })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

/* ---------- создание ---------- */
router.post("/", async (req, res) => {
  try {
    const userId = req.user.id;
    const name = String(req.body.name || "").trim();
    if (!name || name.length > 60) {
      return res.status(400).json({ error: "Название: от 1 до 60 символов" });
    }

    let type = req.body.type;
    let parent = null;
    const rawParent = req.body.parentId;

    if (rawParent !== undefined && rawParent !== null && rawParent !== "") {
      parent = await Category.findOne({ where: { id: Number(rawParent), userId } });
      if (!parent) {
        return res.status(404).json({ error: "Основная категория не найдена" });
      }
      if (parent.parentId != null) {
        return res.status(400).json({ error: "Подкатегорию нельзя вложить в подкатегорию" });
      }
      type = parent.type; // подкатегория наследует тип родителя
    }

    if (!TYPES.includes(type)) {
      return res.status(400).json({ error: "Укажите тип: доход или расход" });
    }

    const budget = parseBudget(req.body.budget);
    if (budget === false) {
      return res.status(400).json({ error: "Бюджет должен быть положительным числом" });
    }
    if (budget != null && (parent || type !== "expense")) {
      return res
        .status(400)
        .json({ error: "Бюджет можно задать только основной категории расходов" });
    }

    if (await nameTaken({ userId, type, parentId: parent ? parent.id : null, name })) {
      return res.status(409).json({ error: "Категория с таким названием уже есть" });
    }

    const created = await Category.create({
      userId,
      name,
      type,
      parentId: parent ? parent.id : null,
      budget: budget ?? null,
    });
    res.status(201).json(serialize(created));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

/* ---------- стандартный набор (уже существующие названия пропускаются) ---------- */
router.post("/defaults", async (req, res) => {
  try {
    const userId = req.user.id;
    const type = req.body.type;
    if (!TYPES.includes(type)) {
      return res.status(400).json({ error: "Укажите тип: доход или расход" });
    }

    for (const [mainName, subs] of Object.entries(DEFAULTS[type])) {
      let main = await nameTaken({ userId, type, parentId: null, name: mainName });
      if (!main) {
        main = await Category.create({ userId, name: mainName, type, parentId: null });
      }
      for (const subName of subs) {
        const exists = await nameTaken({ userId, type, parentId: main.id, name: subName });
        if (!exists) {
          await Category.create({ userId, name: subName, type, parentId: main.id });
        }
      }
    }

    const list = await Category.findAll({
      where: { userId },
      order: [
        ["name", "ASC"],
        ["id", "ASC"],
      ],
    });
    res.json(list.map(serialize));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

/* ---------- изменение: название и бюджет (тип и родителя менять нельзя) ---------- */
router.put("/:id", async (req, res) => {
  try {
    const userId = req.user.id;
    const cat = await Category.findOne({ where: { id: Number(req.params.id), userId } });
    if (!cat) return res.status(404).json({ error: "Категория не найдена" });

    if (req.body.name !== undefined) {
      const name = String(req.body.name || "").trim();
      if (!name || name.length > 60) {
        return res.status(400).json({ error: "Название: от 1 до 60 символов" });
      }
      if (
        await nameTaken({
          userId,
          type: cat.type,
          parentId: cat.parentId,
          name,
          exceptId: cat.id,
        })
      ) {
        return res.status(409).json({ error: "Категория с таким названием уже есть" });
      }
      cat.name = name;
    }

    const budget = parseBudget(req.body.budget);
    if (budget === false) {
      return res.status(400).json({ error: "Бюджет должен быть положительным числом" });
    }
    if (budget !== undefined) {
      if (budget != null && (cat.parentId != null || cat.type !== "expense")) {
        return res
          .status(400)
          .json({ error: "Бюджет можно задать только основной категории расходов" });
      }
      cat.budget = budget; // null = бюджет убран
    }

    await cat.save();
    res.json(serialize(cat));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

/* ---------- удаление ---------- */
// Подкатегории удаляются вместе с основной, операции остаются «Без категории»
router.delete("/:id", async (req, res) => {
  try {
    const deleted = await Category.destroy({
      where: { id: Number(req.params.id), userId: req.user.id },
    });
    if (!deleted) return res.status(404).json({ error: "Категория не найдена" });
    res.json({ message: "Категория удалена" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

module.exports = router;
