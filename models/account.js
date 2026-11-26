"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class Account extends Model {
    static associate(models) {
      Account.belongsTo(models.User, { foreignKey: "userId", as: "user" });
      Account.hasMany(models.Transaction, { foreignKey: "accountId", as: "transactions" });
    }
  }
  Account.init(
    {
      userId: { type: DataTypes.INTEGER, allowNull: false },
      name: { type: DataTypes.STRING(60), allowNull: false },
      type: {
        type: DataTypes.STRING(10), // cash | card | savings
        allowNull: false,
        validate: { isIn: [["cash", "card", "savings"]] },
      },
      currency: { type: DataTypes.STRING(3), allowNull: false },
      initialBalance: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    },
    { sequelize, modelName: "Account", tableName: "Accounts" },
  );
  return Account;
};