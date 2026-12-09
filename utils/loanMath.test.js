const assert = require("node:assert/strict");
const { test } = require("node:test");
const { applyExtra, buildSchedule, fixedParams, simulate } = require("./loanMath");

const state = {
  balance: 10000, annualRate: 12, remainingMonths: 12, paymentType: "annuity",
  paymentDay: 31, nextDueDate: "2027-01-31",
};

test("annuity schedule repays principal with equal scheduled payments and a final adjustment", () => {
  const rows = buildSchedule(state);
  assert.equal(rows.length, 12);
  assert(rows.slice(0, -1).every(row => row.payment === 888.49));
  assert.equal(rows[1].date, "2027-02-28");
  assert.equal(rows[2].date, "2027-03-31");
  assert.equal(rows.at(-1).balance, 0);
  assert.equal(rows.reduce((sum, row) => sum + Math.round(row.principal * 100), 0), 1_000_000);
});

test("early annuity repayment preserves the chosen term or payment", () => {
  const shortened = applyExtra(state, 5000, "shorten");
  assert.equal(shortened.remainingMonths, 6);
  assert.equal(shortened.annuityAmount, fixedParams(state).payment);
  assert.equal(buildSchedule({ ...state, ...shortened })[0].payment, 888.49);
  assert.equal(simulate(state, { oneTime: 5000 }).nextPayment, 888.49);
  const reduced = applyExtra(state, 5000, "reduce");
  assert.equal(reduced.remainingMonths, 12);
  assert.equal(reduced.annuityAmount, 444.24);
});

test("small and high-interest annuities do not produce an empty schedule", () => {
  for (const [balance, annualRate] of [[0.01, 0], [1, 100]]) {
    const rows = buildSchedule({ ...state, balance, annualRate, remainingMonths: 600 });
    assert(rows.length > 0);
    assert.equal(rows.at(-1).balance, 0);
  }
});
