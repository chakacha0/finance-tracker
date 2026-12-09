"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class User extends Model {
    static associate(models) {
      User.hasMany(models.Transaction, {
        foreignKey: "userId",
        as: "transactions",
        onDelete: "CASCADE",
      });
    }
  }
  User.init(
    {
      email: DataTypes.STRING,
      emailVerifiedAt: DataTypes.DATE,
      emailVerificationHash: DataTypes.STRING(64),
      emailVerificationExpiresAt: DataTypes.DATE,
      passwordHash: DataTypes.STRING,
      refreshToken: DataTypes.STRING,
      baseCurrency: {
        type: DataTypes.STRING(3),
        allowNull: false,
        defaultValue: "BYN", // основная валюта пользователя
      },
      role: {
        type: DataTypes.STRING(10),
        allowNull: false,
        defaultValue: "user", // "user" или "admin"
      },
    },
    {
      sequelize,
      modelName: "User",
    },
  );
  return User;
};
