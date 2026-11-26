const { User } = require("../models");

// Ставить ПОСЛЕ authMiddleware: роль проверяется по базе, а не по токену,
// поэтому смена роли действует сразу, а подделать её в токене нельзя.
module.exports = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id, { attributes: ["id", "role"] });
    if (!user || user.role !== "admin") {
      return res.status(403).json({ error: "Доступ только для администратора" });
    }
    next();
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
};