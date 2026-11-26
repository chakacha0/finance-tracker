"use strict";
const { Model } = require("sequelize");

// Категория операций. Два уровня: основная (parentId = null) и подкатегория.
// Тип (income / expense) задаётся у основной категории, подкатегории его наследуют.
// Бюджет (месячный лимит) можно задать только основной категории расходов.
module.exports = (sequelize, DataTypes) => {
  class Category extends Model {
    static associate(models) {
      Category.belongsTo(models.User, { foreignKey: "userId", as: "user" });
      Category.belongsTo(models.Category, { foreignKey: "parentId", as: "parent" });
      Category.hasMany(models.Category, {
        foreignKey: "parentId",
        as: "children",
        onDelete: "CASCADE",
      });
      Category.hasMany(models.Transaction, {
        foreignKey: "categoryId",
        as: "transactions",
      });
    }
  }

  Category.init(
    {
      userId: { type: DataTypes.INTEGER, allowNull: false },
      name: { type: DataTypes.STRING(255), allowNull: false },
      type: {
        type: DataTypes.STRING(10),
        allowNull: false,
        validate: { isIn: [["income", "expense"]] },
      },
      parentId: { type: DataTypes.INTEGER, allowNull: true },
      budget: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
    },
    { sequelize, modelName: "Category", tableName: "Categories" },
  );

  return Category;
};