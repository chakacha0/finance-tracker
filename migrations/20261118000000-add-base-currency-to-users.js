"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("Users", "baseCurrency", {
      type: Sequelize.STRING(3),
      allowNull: false,
      defaultValue: "BYN",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("Users", "baseCurrency");
  },
};
