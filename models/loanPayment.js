"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class LoanPayment extends Model {
    static associate(models) {
      LoanPayment.belongsTo(models.Loan, { foreignKey: "loanId", as: "loan" });
    }
  }
  LoanPayment.init(
    {
      loanId: { type: DataTypes.INTEGER, allowNull: false },
      date: { type: DataTypes.DATEONLY, allowNull: false },
      amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      interestPart: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
      principalPart: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      kind: { type: DataTypes.STRING(10), allowNull: false }, // regular | extra
      extraMode: { type: DataTypes.STRING(10), allowNull: true }, // shorten | reduce
      balanceAfter: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    },
    { sequelize, modelName: "LoanPayment", tableName: "LoanPayments" },
  );
  return LoanPayment;
};