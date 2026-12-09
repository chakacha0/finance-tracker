"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("Deposits", {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "Users", key: "id" },
        onDelete: "CASCADE",
      },
      name: { type: Sequelize.STRING(60), allowNull: false },
      kind: { type: Sequelize.STRING(12), allowNull: false },
      revocable: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      currency: { type: Sequelize.STRING(3), allowNull: false },
      initialAmount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      balance: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      annualRate: { type: Sequelize.DECIMAL(6, 3), allowNull: false },
      termMonths: { type: Sequelize.INTEGER, allowNull: false },
      startDate: { type: Sequelize.DATEONLY, allowNull: false },
      endDate: { type: Sequelize.DATEONLY, allowNull: false },
      payoutType: { type: Sequelize.STRING(14), allowNull: false },
      payoutAccountId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "Accounts", key: "id" },
        onDelete: "SET NULL",
      },
      accrued: { type: Sequelize.DECIMAL(16, 6), allowNull: false, defaultValue: 0 },
      accrualDate: { type: Sequelize.DATEONLY, allowNull: false },
      periodIndex: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      paidInterest: { type: Sequelize.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      status: { type: Sequelize.STRING(10), allowNull: false, defaultValue: "active" },
      closedAt: { type: Sequelize.DATEONLY, allowNull: true },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addIndex("Deposits", ["userId"]);

    await queryInterface.createTable("DepositOperations", {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      depositId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "Deposits", key: "id" },
        onDelete: "CASCADE",
      },
      kind: { type: Sequelize.STRING(12), allowNull: false },
      amount: { type: Sequelize.DECIMAL(14, 2), allowNull: false },
      date: { type: Sequelize.DATEONLY, allowNull: false },
      accountId: { type: Sequelize.INTEGER, allowNull: true },
      description: { type: Sequelize.STRING, allowNull: true },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addIndex("DepositOperations", ["depositId"]);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("DepositOperations");
    await queryInterface.dropTable("Deposits");
  },
};
