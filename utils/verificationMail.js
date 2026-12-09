const nodemailer = require("nodemailer");

function verificationMailer() {
  const { SMTP_USER, SMTP_APP_PASSWORD, APP_PUBLIC_URL } = process.env;
  const password = SMTP_APP_PASSWORD?.replace(/\s/g, "");
  const port = Number(process.env.SMTP_PORT || 465);
  if (!SMTP_USER || !password || !APP_PUBLIC_URL || ![465, 587].includes(port)) return null;

  let url;
  try {
    url = new URL("/verify-email", APP_PUBLIC_URL);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;

  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user: SMTP_USER, pass: password },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
  });
  return async (email, token) => {
    url.hash = token;
    await transport.sendMail({
      from: { name: "Моя монетка", address: SMTP_USER },
      to: email,
      subject: "Подтвердите почту в «Моей монетке»",
      text: `Откройте ссылку и введите пароль, который вы указали при регистрации:\n${url.href}\n\nСсылка действует 30 минут. Если вы не регистрировались, проигнорируйте письмо.`,
    });
  };
}

module.exports = { verificationMailer };
