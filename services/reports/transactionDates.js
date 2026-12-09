const { Op, cast, col, fn, where } = require("sequelize");

function transactionPeriod(from, to) {
  return where(cast(fn("timezone", "UTC", col("date")), "date"), Op.between, [from, to]);
}

module.exports = { transactionPeriod };
