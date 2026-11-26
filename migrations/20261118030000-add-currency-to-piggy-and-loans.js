"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    for (const table of ["PiggyBanks", "Loans"]) {
      await queryInterface.addColumn(table, "currency", {
        type: Sequelize.STRING(3),
        allowNull: false,
        defaultValue: "BYN",
      });
    }

    // кредиты: валюта владельца
    await queryInterface.sequelize.query(`
      UPDATE "Loans" l SET "currency" = u."baseCurrency"
      FROM "Users" u WHERE u.id = l."userId"
    `);
    // копилки: валюта первого участника (создателя)
    await queryInterface.sequelize.query(`
      UPDATE "PiggyBanks" p SET "currency" = u."baseCurrency"
      FROM "PiggyMembers" m
      JOIN "Users" u ON u.id = m."userId"
      WHERE m."piggyBankId" = p.id
        AND m.id = (SELECT MIN(id) FROM "PiggyMembers" WHERE "piggyBankId" = p.id)
    `);
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("Loans", "currency");
    await queryInterface.removeColumn("PiggyBanks", "currency");
  },
};
