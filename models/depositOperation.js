"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class DepositOperation extends Model {
    static associate(models) {
      DepositOperation.belongsTo(models.Deposit, { foreignKey: "depositId", as: "deposit" });
    }
  }
  DepositOperation.init(
    {
      depositId: { type: DataTypes.INTEGER, allowNull: false },
      // open | topup | withdraw | capitalize | payout | close
      kind: { type: DataTypes.STRING(12), allowNull: false },
      amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      date: { type: DataTypes.DATEONLY, allowNull: false },
      accountId: { type: DataTypes.INTEGER, allowNull: true },
      description: { type: DataTypes.STRING, allowNull: true },
    },
    { sequelize, modelName: "DepositOperation", tableName: "DepositOperations" },
  );
  return DepositOperation;
};
