const assert = require("node:assert/strict");
const { test } = require("node:test");
const { inflateSync } = require("node:zlib");
const { prepareDeposits } = require("./deposits");
const { renderPdf } = require("./pdf");
const { prepareFinancialSummary } = require("./financialSummary");

test("the summary groups timestamps by their UTC calendar date", async () => {
  const models = {
    Transaction: { findAll: async () => [
      { type: "income", amount: 40, currency: "BYN", date: new Date("2026-01-31T23:59:59Z") },
      { type: "income", amount: 20, currency: "BYN", date: new Date("2025-12-31T23:59:59Z") },
    ] },
    Category: { findAll: async () => [] },
    User: { findByPk: async () => ({ baseCurrency: "BYN" }) },
  };
  const result = await prepareFinancialSummary(models, {}, 1, {
    currency: "BYN", filters: { accountIds: [] }, period: { from: "2026-01-01", to: "2026-01-31" },
  });
  assert.equal(result.metrics.income, 40);
  assert.equal(result.comparison.income, 20);
  assert.equal(result.dynamics[0].month, "2026-01");
});

test("a missing deposit exchange rate only makes affected totals unavailable", async () => {
  const deposits = [
    { id: 1, currency: "USD", status: "active", balance: 100, earned: 5, expected: 10 },
    { id: 2, currency: "EUR", status: "closed", balance: 0, earned: 2 },
  ];
  const models = {
    Deposit: { findAll: async () => deposits },
    DepositOperation: { findAll: async () => [{ depositId: 1, amount: 2 }] },
  };
  const depositService = {
    today: () => "2026-01-01",
    settleDeposits: async () => {},
    serializeDeposit: (deposit) => deposit,
  };
  const rates = {
    async getRate(currency) {
      if (currency === "EUR") throw new Error("Missing exchange rate");
      return currency === "USD" ? 3 : 1;
    },
  };
  const { metrics } = await prepareDeposits(models, rates, 1, {
    type: "DEPOSITS", currency: "BYN", filters: { depositIds: [] },
  }, depositService);

  assert.deepEqual(metrics, {
    activeCount: 1, placedAmount: 300, accruedInterest: null, paidInterest: 6, projectedTotalInterest: 30,
  });
});

test("multiline operation descriptions do not push a PDF table row across pages", async () => {
  const buffer = await renderPdf({
    title: "Операции", type: "TRANSACTIONS", currency: "BYN", period: { timeZone: "UTC" },
    metrics: { income: 0, expense: 10, netFlow: -10, operationCount: 1, missing: { income: 0, expense: 0 } },
    operations: [{ date: "2026-01-01", type: "expense", name: "Я\n".repeat(115), amount: 10, currency: "BYN" }],
  });

  const pdf = buffer.toString("latin1");
  assert.equal(pdf.match(/\/Type \/Page\b/g)?.length, 1);
  const maps = [...pdf.matchAll(/\/ToUnicode (\d+) 0 R/g)].map(([, id]) => {
    const stream = new RegExp(`(?:^|\\n)${id} 0 obj[\\s\\S]*?stream\\r?\\n([\\s\\S]*?)\\r?\\nendstream`).exec(pdf);
    return inflateSync(Buffer.from(stream[1], "latin1")).toString();
  });
  assert(maps.some((map) => /<042[fF]/.test(map)), "PDF must include the Unicode mapping for Я");
});
