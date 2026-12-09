"use strict";

const { Model } = require("sequelize");
const { TYPES, STATUSES, GENERATORS } = require("../services/reports/contract");

module.exports = (sequelize, DataTypes) => {
  class Report extends Model {
    static associate(models) {
      Report.belongsTo(models.User, { foreignKey: "userId", as: "user", onDelete: "CASCADE" });
    }
  }

  Report.init({
    userId: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING(160), allowNull: false },
    type: { type: DataTypes.STRING(24), allowNull: false, validate: { isIn: [Object.values(TYPES)] } },
    format: { type: DataTypes.STRING(4), allowNull: false, validate: { isIn: [Object.keys(GENERATORS)] } },
    periodStart: { type: DataTypes.DATEONLY, allowNull: true },
    periodEnd: { type: DataTypes.DATEONLY, allowNull: true },
    currency: { type: DataTypes.STRING(3), allowNull: false },
    parameters: { type: DataTypes.JSONB, allowNull: false },
    status: {
      type: DataTypes.STRING(10), allowNull: false, defaultValue: STATUSES.PENDING,
      validate: { isIn: [Object.values(STATUSES)] },
    },
    fileKey: { type: DataTypes.UUID, allowNull: true },
    fileSize: { type: DataTypes.BIGINT, allowNull: true },
    completedAt: { type: DataTypes.DATE, allowNull: true },
    errorMessage: { type: DataTypes.STRING(255), allowNull: true },
  }, { sequelize, modelName: "Report", tableName: "Reports" });

  return Report;
};
