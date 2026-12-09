"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("Loans", "annuityAmount", {
      type: Sequelize.DECIMAL(12, 2), allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("Loans", "annuityAmount");
  },
};
