"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class Loan extends Model {
    static associate(models) {
      Loan.belongsTo(models.User, { foreignKey: "userId", as: "user" });
      Loan.hasMany(models.LoanPayment, {
        foreignKey: "loanId",
        as: "payments",
        onDelete: "CASCADE",
      });
    }
  }
  Loan.init(
    {
      userId: { type: DataTypes.INTEGER, allowNull: false },
      name: { type: DataTypes.STRING(60), allowNull: false },
      currency: { type: DataTypes.STRING(3), allowNull: false, defaultValue: "BYN" },
      principal: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      annualRate: { type: DataTypes.DECIMAL(6, 3), allowNull: false },
      termMonths: { type: DataTypes.INTEGER, allowNull: false },
      paymentType: {
        type: DataTypes.STRING(10), // annuity | diff
        allowNull: false,
        validate: { isIn: [["annuity", "diff"]] },
      },
      startDate: { type: DataTypes.DATEONLY, allowNull: false },
      paymentDay: { type: DataTypes.INTEGER, allowNull: false },
      graceDays: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      // текущее состояние
      balance: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      remainingMonths: { type: DataTypes.INTEGER, allowNull: false },
      annuityAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      nextDueDate: { type: DataTypes.DATEONLY, allowNull: true }, // null у закрытого
      status: {
        type: DataTypes.STRING(10), // active | closed
        allowNull: false,
        defaultValue: "active",
      },
    },
    { sequelize, modelName: "Loan", tableName: "Loans" },
  );
  return Loan;
};
