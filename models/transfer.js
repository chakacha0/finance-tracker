"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class Transfer extends Model {
    static associate(models) {
      Transfer.belongsTo(models.Account, { foreignKey: "fromAccountId", as: "fromAccount" });
      Transfer.belongsTo(models.Account, { foreignKey: "toAccountId", as: "toAccount" });
    }
  }
  Transfer.init(
    {
      userId: { type: DataTypes.INTEGER, allowNull: false },
      fromAccountId: { type: DataTypes.INTEGER, allowNull: false },
      toAccountId: { type: DataTypes.INTEGER, allowNull: false },
      fromAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: false }, // списано (в валюте счёта-источника)
      toAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: false }, // зачислено (в валюте счёта-получателя)
      date: { type: DataTypes.DATEONLY, allowNull: false },
      description: { type: DataTypes.STRING(255), allowNull: true },
    },
    { sequelize, modelName: "Transfer", tableName: "Transfers" },
  );
  return Transfer;
};