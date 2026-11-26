"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. таблица категорий
    await queryInterface.createTable("Categories", {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "Users", key: "id" },
        onDelete: "CASCADE",
      },
      name: { type: Sequelize.STRING(255), allowNull: false },
      type: { type: Sequelize.STRING(10), allowNull: false },
      parentId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "Categories", key: "id" },
        onDelete: "CASCADE", // удалили основную категорию: подкатегории тоже удаляются
      },
      budget: { type: Sequelize.DECIMAL(12, 2), allowNull: true },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addIndex("Categories", ["userId", "type"]);

    // 2. ссылка на категорию в транзакциях
    await queryInterface.addColumn("Transactions", "categoryId", {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: "Categories", key: "id" },
      onDelete: "SET NULL", // удалили категорию: операции остаются «Без категории»
    });
    await queryInterface.addIndex("Transactions", ["categoryId"]);

    // 3. перенос старых текстовых категорий: для каждого пользователя
    //    из уникальных пар (название, тип) создаём категории и проставляем categoryId
    await queryInterface.sequelize.query(`
      INSERT INTO "Categories" ("userId", name, type, "createdAt", "updatedAt")
      SELECT DISTINCT "userId", TRIM(category), type::text, NOW(), NOW()
      FROM "Transactions"
      WHERE "userId" IS NOT NULL AND category IS NOT NULL AND TRIM(category) <> ''
    `);
    await queryInterface.sequelize.query(`
      UPDATE "Transactions" t
      SET "categoryId" = c.id
      FROM "Categories" c
      WHERE c."userId" = t."userId"
        AND c.name = TRIM(t.category)
        AND c.type = t.type::text
        AND c."parentId" IS NULL
    `);
  },

  async down(queryInterface) {
    await queryInterface.removeIndex("Transactions", ["categoryId"]);
    await queryInterface.removeColumn("Transactions", "categoryId");
    await queryInterface.dropTable("Categories");
  },
};
