const { Op } = require("sequelize");
const { round2 } = require("../../utils/depositMath");

async function prepareDeposits(models, rateService, userId, definition, service = require("../../utils/deposits")) {
  const date = service.today();
  await service.settleDeposits(userId, date);
  const { filters, currency } = definition;
  const where = { userId, status: filters.status || { [Op.in]: ["active", "closed"] } };
  if (filters.currency) where.currency = filters.currency;
  if (filters.depositIds.length) where.id = { [Op.in]: filters.depositIds };
  const deposits = await models.Deposit.findAll({ where, order: [["id", "ASC"]] });
  const ids = deposits.map((deposit) => deposit.id);
  const payouts = ids.length ? await models.DepositOperation.findAll({
    where: { depositId: { [Op.in]: ids }, kind: "payout" },
    attributes: ["depositId", "amount"], raw: true,
  }) : [];
  const paidByDeposit = new Map();
  for (const payout of payouts) {
    paidByDeposit.set(payout.depositId, round2((paidByDeposit.get(payout.depositId) || 0) + Number(payout.amount)));
  }
  const items = deposits.map((deposit) => {
    const data = service.serializeDeposit(deposit, date);
    return {
      id: data.id, name: data.name, bank: null, amount: data.balance, currency: data.currency,
      annualRate: data.annualRate, startDate: data.startDate, endDate: data.endDate, status: data.status,
      accruedInterest: data.earned, paidInterest: paidByDeposit.get(data.id) || 0,
      projectedTotalInterest: data.status === "active" ? data.expected : null,
    };
  });
  const distribution = new Map();
  for (const item of items) {
    if (item.status !== "active") continue;
    distribution.set(item.currency, round2((distribution.get(item.currency) || 0) + item.amount));
  }

  const foreign = [...new Set(items.map((item) => item.currency))].filter((code) => code !== currency);
  const rates = new Map([[currency, 1]]);
  if (foreign.length) {
    const [target, ...sources] = await Promise.allSettled([currency, ...foreign].map((code) => rateService.getRate(code, date)));
    if (target.status === "fulfilled") {
      sources.forEach((source, index) => {
        if (source.status === "fulfilled") rates.set(foreign[index], source.value / target.value);
      });
    }
  }
  function total(field, activeOnly = false) {
    const selected = activeOnly ? items.filter((item) => item.status === "active") : items;
    if (selected.some((item) => item[field] !== 0 && !rates.has(item.currency))) return null;
    return round2(selected.reduce((sum, item) => sum + item[field] * (rates.get(item.currency) || 0), 0));
  }
  const metrics = {
    activeCount: items.filter((item) => item.status === "active").length,
    placedAmount: total("amount", true),
    accruedInterest: total("accruedInterest"),
    paidInterest: total("paidInterest"),
    projectedTotalInterest: total("projectedTotalInterest", true),
  };
  return {
    type: definition.type, title: definition.title, period: definition.period, currency,
    asOf: date, periodApplied: false,
    metrics, deposits: items,
    distribution: [...distribution].map(([code, amount]) => ({ currency: code, amount })).sort((a, b) => a.currency.localeCompare(b.currency)),
    insights: [metrics.accruedInterest === null ? "Общая доходность недоступна: отсутствуют курсы валют." :
      `Начисленные за всё время проценты по выбранным вкладам: ${metrics.accruedInterest} ${currency}.`],
  };
}

module.exports = { prepareDeposits };
