const express = require("express");
const bcrypt = require("bcrypt");
const { Op, col, fn, where } = require("sequelize");
const { randomBytes } = require("node:crypto");
const { User, sequelize } = require("../models");
const validatePassword = require("../utils/validatePassword");
const { generateTokens, hashToken } = require("../utils/tokens");
const jwt = require("jsonwebtoken");
const authMiddleware = require("../middleware/auth");
const { verificationMailer } = require("../utils/verificationMail");

const router = express.Router();
const tokenLifetime = 30 * 60 * 1000;
const resendDelay = 60 * 1000;
const validEmail = /^[^\s\p{C}@,;<>()[\]:"\\]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/iu;

function credentials(body) {
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = body?.password;
  return email.length && email.length <= 254 && typeof password === "string" && password
    ? { email, password }
    : null;
}

function issueVerification() {
  const token = randomBytes(32).toString("hex");
  return {
    token,
    fields: {
      emailVerificationHash: hashToken(token),
      emailVerificationExpiresAt: new Date(Date.now() + tokenLifetime),
    },
  };
}

async function sendVerification(send, email, token) {
  try {
    await send(email, token);
    return true;
  } catch (error) {
    console.error("Email verification delivery failed", { code: error.code });
    return false;
  }
}

async function findUser(email) {
  return await User.findOne({ where: { email } }) ?? User.findOne({
    where: where(fn("lower", col("email")), email.toLowerCase()), order: [["id", "ASC"]],
  });
}

router.post("/register", async (req, res) => {
  try {
    const input = credentials(req.body);
    if (!input || !validEmail.test(input.email)) return res.status(400).json({ error: "Введите корректный email и пароль." });
    const email = input.email.toLowerCase();
    const { password } = input;

    const passwordErrors = validatePassword(password);
    if (passwordErrors.length > 0) {
      return res.status(400).json({
        error: "Пароль не соответствует требованиям",
        details: passwordErrors,
      });
    }

    const send = verificationMailer();
    if (!send) return res.status(503).json({ error: "Отправка писем пока недоступна." });

    const passwordHash = await bcrypt.hash(password, 10);
    const { token, fields } = issueVerification();
    const user = await sequelize.transaction(async (transaction) => {
      // The old schema permits duplicate emails. Serialize registrations of the same address.
      await sequelize.query("SELECT pg_advisory_xact_lock(hashtext(:email))", {
        replacements: { email }, transaction,
      });
      if (await User.findOne({ where: where(fn("lower", col("email")), email), transaction })) return null;
      return User.create({ email, passwordHash, ...fields }, { transaction });
    });
    if (!user) {
      return res
        .status(409)
        .json({ error: "Пользователь с таким email уже существует" });
    }

    return res.status(201).json({
      id: user.id,
      email: user.email,
      verificationEmailSent: await sendVerification(send, user.email, token),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

router.post("/verify-email", async (req, res) => {
  const { token, password } = req.body ?? {};
  const invalid = () => res.status(400).json({ error: "Ссылка недействительна, уже использована или устарела." });
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return invalid();
  if (typeof password !== "string" || !password) return res.status(400).json({ error: "Введите пароль." });
  const emailVerificationHash = hashToken(token);
  const pending = { emailVerificationHash, emailVerifiedAt: null };
  const user = await User.findOne({
    where: { ...pending, emailVerificationExpiresAt: { [Op.gt]: new Date() } },
  });
  if (!user) return invalid();
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(400).json({ error: "Неверный пароль." });
  }
  const [changed] = await User.update({
    emailVerifiedAt: new Date(), emailVerificationHash: null, emailVerificationExpiresAt: null,
  }, {
    where: { id: user.id, ...pending, emailVerificationExpiresAt: { [Op.gt]: new Date() } },
  });
  if (!changed) return invalid();
  return res.json({ message: "Почта подтверждена." });
});

router.post("/resend-verification", async (req, res) => {
  const input = credentials(req.body);
  if (!input) return res.status(400).json({ error: "Введите корректный email и пароль." });
  const user = await findUser(input.email);
  if (!user?.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
    return res.status(401).json({ error: "Неверный email или пароль" });
  }
  if (user.emailVerifiedAt) return res.status(409).json({ error: "Почта уже подтверждена." });
  const send = verificationMailer();
  if (!send) return res.status(503).json({ error: "Отправка писем пока недоступна." });
  const { token, fields } = issueVerification();
  const [changed] = await User.update(fields, { where: {
    id: user.id, emailVerifiedAt: null,
    [Op.or]: [
      { emailVerificationExpiresAt: null },
      { emailVerificationExpiresAt: { [Op.lte]: new Date(Date.now() + tokenLifetime - resendDelay) } },
    ],
  } });
  if (!changed) return res.status(429).json({ error: "Повторить отправку можно через минуту." });
  if (!(await sendVerification(send, user.email, token))) {
    return res.status(503).json({ error: "Не удалось отправить письмо. Повторите попытку через минуту." });
  }
  return res.json({ message: "Письмо отправлено. Проверьте почту." });
});

router.post("/login", async (req, res) => {
  try {
    const input = credentials(req.body);
    if (!input) return res.status(400).json({ error: "Введите корректный email и пароль." });
    const { email, password } = input;

    const user = await findUser(email);
    if (!user?.passwordHash) {
      return res.status(401).json({ error: "Неверный email или пароль" });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: "Неверный email или пароль" });
    }
    if (!user.emailVerifiedAt) {
      return res.status(403).json({ error: "Подтвердите почту перед входом.", details: { emailUnverified: true } });
    }

    const { accessToken, refreshToken } = generateTokens(user);
    user.refreshToken = hashToken(refreshToken);
    await user.save();

    return res.json({ accessToken, refreshToken });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

router.post("/refresh", async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ error: "refreshToken обязателен" });
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch (e) {
      return res.status(401).json({ error: "Недействительный refresh-токен" });
    }

    const user = await User.findByPk(decoded.id);
    if (!user?.emailVerifiedAt || user.refreshToken !== hashToken(refreshToken)) {
      return res.status(401).json({ error: "Недействительный refresh-токен" });
    }

    const tokens = generateTokens(user);
    user.refreshToken = hashToken(tokens.refreshToken);
    await user.save();

    return res.json(tokens);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Внутренняя ошибка сервера" });
  }
});

router.post("/logout", authMiddleware, async (req, res) => {
  await User.update({ refreshToken: null }, { where: { id: req.user.id } });
  return res.json({ message: "Выход выполнен" });
});

module.exports = router;
