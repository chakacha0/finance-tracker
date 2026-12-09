// Расчёт процентов по вкладам. Все даты — строки YYYY-MM-DD.
// Проценты начисляются каждый день по простой формуле balance * rate / 365,
// а раз в месяц (в день, соответствующий дате открытия) капитализируются
// или выплачиваются, в зависимости от типа выплаты.

const EARLY_RATE = 0.1; // % годовых, по которым пересчитываются проценты при досрочном закрытии

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const round6 = (n) => Math.round(n * 1e6) / 1e6;

const pad = (n) => String(n).padStart(2, "0");

function addMonths(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const total = m - 1 + n;
  const yy = y + Math.floor(total / 12);
  const mm = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  return `${yy}-${pad(mm + 1)}-${pad(Math.min(d, last))}`;
}

function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

function accrue(st, date, rate) {
  const days = daysBetween(st.accrualDate, date);
  if (days > 0) {
    st.accrued = round6(st.accrued + (st.balance * rate) / 100 / 365 * days);
    st.accrualDate = date;
  }
}

// state: { balance, accrued, accrualDate, periodIndex, paidInterest }
// params: { startDate, termMonths, annualRate, payoutType }
// Возвращает новое состояние и события месяцев, наступивших к дате upTo.
function advance(state, upTo, params) {
  const { startDate, termMonths, annualRate, payoutType } = params;
  const end = addMonths(startDate, termMonths);
  const limit = upTo < end ? upTo : end;
  const st = { ...state };
  const events = [];

  while (st.periodIndex < termMonths) {
    const next = addMonths(startDate, st.periodIndex + 1);
    if (next > limit) break;
    accrue(st, next, annualRate);
    st.periodIndex += 1;
    if (payoutType === "end") continue;

    const amount = round2(st.accrued);
    if (amount <= 0) continue;
    st.accrued = round6(st.accrued - amount);
    st.paidInterest = round2(st.paidInterest + amount);
    if (payoutType === "capitalization") {
      st.balance = round2(st.balance + amount);
      events.push({ date: next, type: "capitalize", amount });
    } else {
      events.push({ date: next, type: "payout", amount });
    }
  }
  accrue(st, limit, annualRate);
  return { state: st, events };
}

// Сколько всего процентов принесёт вклад к концу срока (выплачено + будет начислено)
function expectedProfit(state, params) {
  const { state: s } = advance(state, addMonths(params.startDate, params.termMonths), params);
  return round2(s.paidInterest + s.accrued);
}

// Проценты, оставшиеся к выплате при досрочном закрытии (пересчёт по сниженной ставке)
function earlyInterest(accrued, annualRate) {
  if (!(annualRate > 0)) return 0;
  return round2(accrued * Math.min(1, EARLY_RATE / annualRate));
}

module.exports = {
  EARLY_RATE,
  round2,
  addMonths,
  daysBetween,
  advance,
  expectedProfit,
  earlyInterest,
};
