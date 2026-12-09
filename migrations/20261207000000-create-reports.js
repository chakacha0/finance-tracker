"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable("Reports", {
        id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
        userId: {
          type: Sequelize.INTEGER, allowNull: false,
          references: { model: "Users", key: "id" }, onDelete: "CASCADE",
        },
        title: { type: Sequelize.STRING(160), allowNull: false },
        type: { type: Sequelize.STRING(24), allowNull: false },
        format: { type: Sequelize.STRING(4), allowNull: false },
        periodStart: { type: Sequelize.DATEONLY, allowNull: true },
        periodEnd: { type: Sequelize.DATEONLY, allowNull: true },
        currency: { type: Sequelize.STRING(3), allowNull: false },
        parameters: { type: Sequelize.JSONB, allowNull: false },
        status: { type: Sequelize.STRING(10), allowNull: false, defaultValue: "PENDING" },
        fileKey: { type: Sequelize.UUID, allowNull: true, unique: true },
        fileSize: { type: Sequelize.BIGINT, allowNull: true },
        completedAt: { type: Sequelize.DATE, allowNull: true },
        errorMessage: { type: Sequelize.STRING(255), allowNull: true },
        createdAt: { type: Sequelize.DATE, allowNull: false },
        updatedAt: { type: Sequelize.DATE, allowNull: false },
      }, { transaction });

      await queryInterface.sequelize.query(`
        ALTER TABLE "Reports"
        ADD CONSTRAINT reports_type_format_check CHECK (
          "type" IN ('FINANCIAL_SUMMARY', 'TRANSACTIONS', 'BUDGET_EXECUTION', 'DEPOSITS') AND
          ("format" IN ('PDF', 'XLSX') OR ("format" = 'CSV' AND "type" = 'TRANSACTIONS'))
        ),
        ADD CONSTRAINT reports_currency_check CHECK ("currency" IN ('BYN', 'USD', 'EUR', 'RUB')),
        ADD CONSTRAINT reports_period_check CHECK (
          ("periodStart" IS NULL AND "periodEnd" IS NULL) OR
          ("periodStart" IS NOT NULL AND "periodEnd" IS NOT NULL AND "periodStart" <= "periodEnd")
        ),
        ADD CONSTRAINT reports_status_check CHECK (
          "status" IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED') AND
          ("fileSize" IS NULL OR "fileSize" >= 0) AND
          ("status" <> 'COMPLETED' OR ("fileKey" IS NOT NULL AND "fileSize" IS NOT NULL AND "completedAt" IS NOT NULL))
        )
      `, { transaction });
      await queryInterface.addIndex("Reports", ["userId", "createdAt", "id"], { name: "reports_user_history", transaction });
      await queryInterface.addIndex("Reports", ["userId", "type", "createdAt", "id"], { name: "reports_user_type_history", transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("Reports");
  },
};
