"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const account = (allowNull = false) => ({
      type: Sequelize.INTEGER,
      allowNull,
      references: { model: "Accounts", key: "id" },
      onDelete: "RESTRICT", // счёт с переводами удалить нельзя
    });
    await queryInterface.createTable("Transfers", {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "Users", key: "id" },
        onDelete: "CASCADE",
      },
      fromAccountId: account(),
      toAccountId: account(),
      fromAmount: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
      toAmount: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
      date: { type: Sequelize.DATEONLY, allowNull: false },
      description: { type: Sequelize.STRING(255), allowNull: true },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addIndex("Transfers", ["userId"]);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("Transfers");
  },
};
