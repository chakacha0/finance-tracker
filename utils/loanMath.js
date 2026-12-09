// Расчёты по кредитам. Чистые функции: без БД и без побочных эффектов.
// Даты — строки "YYYY-MM-DD", деньги округляются до копеек на каждом шаге.

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const monthlyRate = (annualRate) => Number(annualRate) / 100 / 12;
const MAX_MONTHS = 1200; // защита от бесконечного цикла

/* ---------- даты ---------- */

const pad = (n) => String(n).padStart(2, "0");
const toStr = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`; // m: 0..11
const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

// дата, сдвинутая на N месяцев, с нужным днём платежа (в коротких месяцах — последний день)
function addMonths(dateStr, months, paymentDay) {
  const [y, m] = dateStr.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  return toStr(ny, nm, Math.min(paymentDay, daysInMonth(ny, nm)));
}

// дата первого платежа: следующий месяц после даты оформления
const firstPaymentDate = (startDate, paymentDay) => addMonths(startDate, 1, paymentDay);

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000); // b - a

/* ---------- платежи ---------- */

function annuityPayment(balance, rate, months) {
  if (months <= 0) return round2(balance);
  if (balance <= 0) return 0;
  const payment = rate === 0
    ? balance / months
    : (balance * rate) / -Math.expm1(-months * Math.log1p(rate));
  // A rounded payment must still repay at least one cent of principal.
  return Math.max(round2(payment), round2(round2(balance * rate) + 0.01));
}

// «Зафиксированные» параметры текущего состояния кредита:
// аннуитет — сумма платежа, дифф — доля основного долга за месяц
function fixedParams(state) {
  const rate = monthlyRate(state.annualRate);
  const { balance, remainingMonths, paymentType } = state;
  return paymentType === "annuity"
    ? { payment: state.annuityAmount ?? annuityPayment(balance, rate, remainingMonths) }
    : { principalPart: round2(balance / remainingMonths) };
}

/**
 * График оставшихся платежей.
 * state: { balance, annualRate, remainingMonths, paymentType, nextDueDate, paymentDay }
 * opts.extraMonthly — доплата к каждому платежу (идёт целиком в основной долг)
 * opts.fixed — зафиксированные параметры (по умолчанию считаются из state)
 */
function buildSchedule(state, { extraMonthly = 0, fixed } = {}) {
  const rate = monthlyRate(state.annualRate);
  const fx = fixed || fixedParams(state);
  const rows = [];
  let balance = round2(state.balance);
  let date = state.nextDueDate;

  while (balance > 0 && rows.length < MAX_MONTHS) {
    const interest = round2(balance * rate);
    const planned =
      state.paymentType === "annuity" ? fx.payment - interest : fx.principalPart;
    // последний платёж (по сроку или когда долг уже меньше платежа) закрывает остаток
    const isLast = rows.length + 1 >= state.remainingMonths && !fixed;
    let principal = isLast ? balance : round2(planned + extraMonthly);
    if (principal <= 0) break; // платёж не покрывает проценты — график не сойдётся
    principal = Math.min(principal, balance);
    balance = round2(balance - principal);
    rows.push({
      n: rows.length + 1,
      date,
      payment: round2(principal + interest),
      interest,
      principal,
      balance,
    });
    date = addMonths(date, 1, state.paymentDay);
  }
  return rows;
}

const summarize = (rows) => ({
  months: rows.length,
  interest: round2(rows.reduce((s, r) => s + r.interest, 0)),
  total: round2(rows.reduce((s, r) => s + r.payment, 0)),
  endDate: rows.length ? rows[rows.length - 1].date : null,
});

// ближайший платёж (первая строка графика)
function nextPayment(state) {
  const [first] = buildSchedule(state);
  return first || null;
}

/**
 * Досрочное погашение: amount целиком уменьшает основной долг.
 * mode: "shorten" — платёж прежний, срок короче; "reduce" — срок прежний, платёж меньше.
 * Возвращает остаток, срок и зафиксированный аннуитетный платёж.
 */
function applyExtra(state, amount, mode) {
  const balance = round2(state.balance - amount);
  if (balance <= 0) return { balance: 0, remainingMonths: 0, annuityAmount: null };
  if (mode === "reduce") return {
    balance, remainingMonths: state.remainingMonths,
    annuityAmount: state.paymentType === "annuity"
      ? annuityPayment(balance, monthlyRate(state.annualRate), state.remainingMonths)
      : null,
  };

  // shorten: держим прежние параметры платежа и смотрим, за сколько закроется
  const fixed = fixedParams(state);
  const rows = buildSchedule({ ...state, balance }, { fixed });
  return {
    balance, remainingMonths: Math.min(state.remainingMonths, rows.length || 1),
    annuityAmount: fixed.payment ?? null,
  };
}

/**
 * «А что если»: сравнение с текущим графиком.
 * oneTime — разовое досрочное, extraMonthly — доплата каждый месяц.
 */
function simulate(state, { oneTime = 0, extraMonthly = 0, mode = "shorten" } = {}) {
  const base = summarize(buildSchedule(state));
  let scenarioState = state;
  let fixed;
  if (oneTime > 0) {
    const next = applyExtra(state, Math.min(oneTime, state.balance), mode);
    scenarioState = { ...state, ...next };
    if (mode === "shorten" && state.paymentType === "diff") fixed = fixedParams(state);
  }
  const rows =
    scenarioState.balance > 0
      ? buildSchedule(scenarioState, { extraMonthly, fixed })
      : [];
  const scenario = summarize(rows);
  return {
    baseline: base,
    scenario,
    savedInterest: round2(base.interest - scenario.interest),
    savedMonths: base.months - scenario.months,
    nextPayment: rows[0] ? rows[0].payment : 0,
  };
}

module.exports = {
  round2,
  monthlyRate,
  annuityPayment,
  addMonths,
  firstPaymentDate,
  daysBetween,
  fixedParams,
  buildSchedule,
  summarize,
  nextPayment,
  applyExtra,
  simulate,
};
