"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const { Op } = Sequelize;
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn("Transactions", "source", {
        type: Sequelize.STRING(16), allowNull: false, defaultValue: "manual",
      }, { transaction });

      // Раньше связанные операции отличались описанием, которое задавал сервер.
      await queryInterface.bulkUpdate("Transactions", { source: "loan" }, {
        type: "expense",
        [Op.or]: [
          { description: { [Op.like]: "Платёж по кредиту «%»" } },
          { description: { [Op.like]: "Досрочное погашение кредита «%»" } },
        ],
      }, { transaction });
      await queryInterface.bulkUpdate("Transactions", { source: "piggy" }, {
        type: "expense", description: { [Op.like]: "Отложено в копилку «%»" },
      }, { transaction });
      await queryInterface.bulkUpdate("Transactions", { source: "adjustment" }, {
        category: "Корректировка баланса", description: "Корректировка баланса",
      }, { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("Transactions", "source");
  },
};
