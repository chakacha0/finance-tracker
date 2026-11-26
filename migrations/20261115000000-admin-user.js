"use strict";
const bcrypt = require("bcrypt");

// Создаёт администратора. Почту и пароль можно задать в .env:
//   ADMIN_EMAIL=admin@monetka.by
//   ADMIN_PASSWORD=ВашНадёжныйПароль
// Запуск: npx sequelize-cli db:seed --seed 20261115000000-admin-user.js
const EMAIL = process.env.ADMIN_EMAIL || "admin@monetka.by";
const PASSWORD = process.env.ADMIN_PASSWORD || "Admin12345!";

module.exports = {
  async up(queryInterface) {
    const [existing] = await queryInterface.sequelize.query(
      'SELECT id FROM "Users" WHERE email = :email',
      { replacements: { email: EMAIL } },
    );

    if (existing.length > 0) {
      // такой пользователь уже есть: просто делаем его администратором
      await queryInterface.sequelize.query(
        `UPDATE "Users" SET role = 'admin', "updatedAt" = NOW() WHERE email = :email`,
        { replacements: { email: EMAIL } },
      );
      return;
    }

    const now = new Date();
    await queryInterface.bulkInsert("Users", [
      {
        email: EMAIL,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role: "admin",
        createdAt: now,
        updatedAt: now,
      },
    ]);
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete("Users", { email: EMAIL });
  },
};
