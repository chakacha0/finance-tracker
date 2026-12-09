"use strict";

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      UPDATE "Accounts"
      SET "type" = CASE WHEN "allowOverdraft" THEN 'credit' ELSE 'card' END
      WHERE "allowOverdraft" OR "type" = 'savings'
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`
      UPDATE "Accounts"
      SET "type" = CASE WHEN "type" = 'credit' THEN 'card' ELSE "type" END,
          "allowOverdraft" = ("type" = 'credit')
      WHERE "type" = 'credit' OR "allowOverdraft"
    `);
  },
};
