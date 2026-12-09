"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class Deposit extends Model {
    static associate(models) {
      Deposit.belongsTo(models.User, { foreignKey: "userId", as: "user" });
      Deposit.hasMany(models.DepositOperation, {
        foreignKey: "depositId",
        as: "operations",
        onDelete: "CASCADE",
      });
    }
  }
  Deposit.init(
    {
      userId: { type: DataTypes.INTEGER, allowNull: false },
      name: { type: DataTypes.STRING(60), allowNull: false },
      kind: {
        type: DataTypes.STRING(12), // classic | replenishable | withdrawable | savings
        allowNull: false,
        validate: { isIn: [["classic", "replenishable", "withdrawable", "savings"]] },
      },
      revocable: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      currency: { type: DataTypes.STRING(3), allowNull: false },
      initialAmount: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      balance: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      annualRate: { type: DataTypes.DECIMAL(6, 3), allowNull: false },
      termMonths: { type: DataTypes.INTEGER, allowNull: false },
      startDate: { type: DataTypes.DATEONLY, allowNull: false },
      endDate: { type: DataTypes.DATEONLY, allowNull: false },
      payoutType: {
        type: DataTypes.STRING(14), // capitalization | monthly | end
        allowNull: false,
        validate: { isIn: [["capitalization", "monthly", "end"]] },
      },
      payoutAccountId: { type: DataTypes.INTEGER, allowNull: true },
      accrued: { type: DataTypes.DECIMAL(16, 6), allowNull: false, defaultValue: 0 },
      accrualDate: { type: DataTypes.DATEONLY, allowNull: false },
      periodIndex: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      paidInterest: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "active" }, // active | closed
      closedAt: { type: DataTypes.DATEONLY, allowNull: true },
    },
    { sequelize, modelName: "Deposit", tableName: "Deposits" },
  );
  return Deposit;
};
