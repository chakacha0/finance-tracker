"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class ExchangeRate extends Model {}
  ExchangeRate.init(
    {
      date: { type: DataTypes.DATEONLY, allowNull: false },
      currency: { type: DataTypes.STRING(3), allowNull: false },
      // сколько BYN стоит ОДНА единица валюты (курс НБ РБ уже поделён на номинал)
      rate: { type: DataTypes.DECIMAL(18, 6), allowNull: false },
    },
    { sequelize, modelName: "ExchangeRate", tableName: "ExchangeRates" },
  );
  return ExchangeRate;
};