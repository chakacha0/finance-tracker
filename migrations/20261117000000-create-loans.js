"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("Loans", {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "Users", key: "id" },
        onDelete: "CASCADE",
      },
      name: { type: Sequelize.STRING(60), allowNull: false },
      principal: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
      annualRate: { type: Sequelize.DECIMAL(6, 3), allowNull: false },
      termMonths: { type: Sequelize.INTEGER, allowNull: false },
      paymentType: { type: Sequelize.STRING(10), allowNull: false },
      startDate: { type: Sequelize.DATEONLY, allowNull: false },
      paymentDay: { type: Sequelize.INTEGER, allowNull: false },
      graceDays: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      balance: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
      remainingMonths: { type: Sequelize.INTEGER, allowNull: false },
      nextDueDate: { type: Sequelize.DATEONLY, allowNull: true },
      status: { type: Sequelize.STRING(10), allowNull: false, defaultValue: "active" },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addIndex("Loans", ["userId"]);

    await queryInterface.createTable("LoanPayments", {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      loanId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "Loans", key: "id" },
        onDelete: "CASCADE",
      },
      date: { type: Sequelize.DATEONLY, allowNull: false },
      amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
      interestPart: { type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
      principalPart: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
      kind: { type: Sequelize.STRING(10), allowNull: false },
      extraMode: { type: Sequelize.STRING(10), allowNull: true },
      balanceAfter: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    await queryInterface.addIndex("LoanPayments", ["loanId"]);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("LoanPayments");
    await queryInterface.dropTable("Loans");
  },
};
