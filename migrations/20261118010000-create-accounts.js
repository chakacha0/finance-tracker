"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("Accounts", {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "Users", key: "id" },
        onDelete: "CASCADE",
      },
      name: { type: Sequelize.STRING(60), allowNull: false },
      type: { type: Sequelize.STRING(10), allowNull: false },
      currency: { type: Sequelize.STRING(3), allowNull: false },
      initialBalance: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addIndex("Accounts", ["userId"]);

    await queryInterface.addColumn("Transactions", "accountId", {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: "Accounts", key: "id" },
      onDelete: "SET NULL",
    });
    await queryInterface.addColumn("Transactions", "currency", {
      type: Sequelize.STRING(3),
      allowNull: true,
    });
    await queryInterface.addIndex("Transactions", ["accountId"]);

    // каждому пользователю — счёт «Основной» в его основной валюте
    await queryInterface.sequelize.query(`
      INSERT INTO "Accounts" ("userId", "name", "type", "currency", "initialBalance", "createdAt", "updatedAt")
      SELECT id, 'Основной', 'card', "baseCurrency", 0, NOW(), NOW() FROM "Users"
    `);
    // все существующие операции привязываем к нему
    await queryInterface.sequelize.query(`
      UPDATE "Transactions" t
      SET "accountId" = a.id, "currency" = a."currency"
      FROM "Accounts" a
      WHERE a."userId" = t."userId"
    `);
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("Transactions", "currency");
    await queryInterface.removeColumn("Transactions", "accountId");
    await queryInterface.dropTable("Accounts");
  },
};
