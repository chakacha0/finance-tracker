"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn("Users", "emailVerifiedAt", { type: Sequelize.DATE }, { transaction });
      await queryInterface.addColumn("Users", "emailVerificationHash", { type: Sequelize.STRING(64) }, { transaction });
      await queryInterface.addColumn("Users", "emailVerificationExpiresAt", { type: Sequelize.DATE }, { transaction });
      // Preserve access for accounts created before verification was introduced.
      await queryInterface.sequelize.query('UPDATE "Users" SET "emailVerifiedAt" = CURRENT_TIMESTAMP', { transaction });
      await queryInterface.addIndex("Users", ["emailVerificationHash"], {
        name: "users_email_verification_hash", unique: true, transaction,
      });
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.removeIndex("Users", "users_email_verification_hash", { transaction });
      for (const column of ["emailVerificationExpiresAt", "emailVerificationHash", "emailVerifiedAt"]) {
        await queryInterface.removeColumn("Users", column, { transaction });
      }
    });
  },
};
