const express = require("express");
const { User } = require("../models");
const authMiddleware = require("../middleware/auth");
const { CURRENCIES } = require("../utils/currencies");

const router = express.Router();

router.use(authMiddleware);

router.get("/", async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: ["id", "email", "role", "baseCurrency", "createdAt"], // без passwordHash
    });

    if (!user) {
      return res.status(404).json({ error: "Пользователь не найден" });
    }

    return res.json(user);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

// Изменение настроек профиля: пока только основная валюта
router.patch("/", async (req, res) => {
  try {
    const { baseCurrency } = req.body;
    if (!CURRENCIES.includes(baseCurrency)) {
      return res
        .status(400)
        .json({ error: `Допустимые валюты: ${CURRENCIES.join(", ")}` });
    }

    const user = await User.findByPk(req.user.id);
    if (!user) {
      return res.status(404).json({ error: "Пользователь не найден" });
    }
    await user.update({ baseCurrency });

    return res.json({
      id: user.id,
      email: user.email,
      role: user.role,
      baseCurrency: user.baseCurrency,
      createdAt: user.createdAt,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

router.delete("/", async (req, res) => {
  try {
    const deleted = await User.destroy({ where: { id: req.user.id } });

    if (!deleted) {
      return res.status(404).json({ error: "Пользователь не найден" });
    }

    return res.json({ message: "Пользователь удалён" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

module.exports = router;