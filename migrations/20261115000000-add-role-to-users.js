"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("Users", "role", {
      type: Sequelize.STRING(10),
      allowNull: false,
      defaultValue: "user", // все существующие пользователи станут обычными
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("Users", "role");
  },
};
