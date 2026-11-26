const express = require("express");
const { fn, col, literal } = require("sequelize");
const { User, Transaction, PiggyBank, PiggyDeposit } = require("../models");
const authMiddleware = require("../middleware/auth");
const requireAdmin = require("../middleware/requireAdmin");

const router = express.Router();

// Все маршруты /admin/* доступны только администратору
router.use(authMiddleware, requireAdmin);

/* ---------- пользователи ---------- */

// Список пользователей + сколько операций у каждого
router.get("/users", async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: ["id", "email", "role", "createdAt"],
      order: [["createdAt", "DESC"]],
      raw: true,
    });

    const counts = await Transaction.findAll({
      attributes: ["userId", [fn("COUNT", col("id")), "count"]],
      group: ["userId"],
      raw: true,
    });
    const byUser = new Map(counts.map((c) => [c.userId, Number(c.count)]));

    res.json(
      users.map((u) => ({ ...u, transactionsCount: byUser.get(u.id) || 0 })),
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

// Удаление пользователя (его операции и членство в копилках удаляются каскадно)
router.delete("/users/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Неверный id" });
    }
    if (id === req.user.id) {
      return res.status(400).json({ error: "Нельзя удалить самого себя" });
    }

    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({ error: "Пользователь не найден" });
    }
    if (user.role === "admin") {
      return res.status(403).json({ error: "Нельзя удалить администратора" });
    }

    await user.destroy();
    res.json({ message: "Пользователь удалён" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

/* ---------- статистика приложения ---------- */

router.get("/stats", async (req, res) => {
  try {
    const [users, transactions, income, expense, piggyBanks, piggySaved, deposits] =
      await Promise.all([
        User.count(),
        Transaction.count(),
        Transaction.sum("amount", { where: { type: "income" } }),
        Transaction.sum("amount", { where: { type: "expense" } }),
        PiggyBank.count(),
        PiggyBank.sum("current"),
        PiggyDeposit.count(),
      ]);

    // регистрации по месяцам за последние 6 месяцев (месяцы без регистраций = 0)
    const rows = await User.findAll({
      attributes: [
        [fn("to_char", col("createdAt"), "YYYY-MM"), "month"],
        [fn("COUNT", col("id")), "count"],
      ],
      group: [literal("month")],
      raw: true,
    });
    const found = new Map(rows.map((r) => [r.month, Number(r.count)]));

    const registrations = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      registrations.push({ month: key, count: found.get(key) || 0 });
    }

    // число подключений Socket.IO прямо сейчас (io кладётся в app в server.js)
    const io = req.app.get("io");
    const online = io ? io.engine.clientsCount : 0;

    res.json({
      users,
      transactions,
      income: Number(income) || 0,
      expense: Number(expense) || 0,
      piggyBanks,
      piggySaved: Number(piggySaved) || 0,
      deposits,
      online,
      registrations,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

module.exports = router;