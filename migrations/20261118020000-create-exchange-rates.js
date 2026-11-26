"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("ExchangeRates", {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      date: { type: Sequelize.DATEONLY, allowNull: false },
      currency: { type: Sequelize.STRING(3), allowNull: false },
      rate: { type: Sequelize.DECIMAL(18, 6), allowNull: false },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
    // один курс на валюту и дату
    await queryInterface.addIndex("ExchangeRates", ["currency", "date"], {
      unique: true,
      name: "exchange_rates_currency_date",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("ExchangeRates");
  },
};
