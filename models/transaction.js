"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class Transaction extends Model {
    static associate(models) {
      Transaction.belongsTo(models.User, {
        foreignKey: "userId",
        as: "user",
      });
      Transaction.belongsTo(models.Account, {
        foreignKey: "accountId",
        as: "account",
      });
      Transaction.belongsTo(models.Category, {
        foreignKey: "categoryId",
        as: "categoryRef",
      });
    }
  }
  Transaction.init(
    {
      amount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
      },
      type: {
        type: DataTypes.ENUM("income", "expense"),
        allowNull: false,
      },
      category: DataTypes.STRING, // текстовое название (пока остаётся для совместимости)
      categoryId: {
        type: DataTypes.INTEGER,
        allowNull: true, // null = «Без категории»
      },
      accountId: {
        type: DataTypes.INTEGER,
        allowNull: true, // счёт, с которого оплачено / на который пришло
      },
      currency: {
        type: DataTypes.STRING(3),
        allowNull: true, // валюта операции = валюта её счёта
      },
      description: DataTypes.STRING,
      date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
      },
      userId: {
        type: DataTypes.INTEGER,
        allowNull: true, // null только у старых записей, созданных до авторизации
      },
      source: {
        type: DataTypes.STRING(16),
        allowNull: false,
        defaultValue: "manual",
      },
    },
    {
      sequelize,
      modelName: "Transaction",
    },
  );
  return Transaction;
};
