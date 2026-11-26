// Добавляет к операциям поле baseAmount — сумму в основной валюте пользователя
// по курсу на дату операции. Если курс получить не удалось, baseAmount = null.

const { normalizeDate } = require("./exchangeRates");

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const POOL = 5; // сколько курсов запрашиваем параллельно

async function addBaseAmounts(service, base, input) {
  const list = Array.isArray(input) ? input : [input];
  const plain = list.map((t) => (t.toJSON ? t.toJSON() : t));
  const dateOf = (t) => normalizeDate(t.date) || new Date().toISOString().slice(0, 10);

  // какие курсы нужны: для каждой пары (валюта, дата) — курс самой валюты и основной
  const need = new Map(); // "USD|2026-11-17" -> { code, date }
  for (const t of plain) {
    const cur = t.currency || base;
    if (cur === base) continue;
    for (const code of [cur, base]) {
      need.set(`${code}|${dateOf(t)}`, { code, date: dateOf(t) });
    }
  }

  const rates = new Map();
  const jobs = [...need.entries()];
  for (let i = 0; i < jobs.length; i += POOL) {
    await Promise.all(
      jobs.slice(i, i + POOL).map(async ([key, { code, date }]) => {
        try {
          rates.set(key, await service.getRate(code, date));
        } catch (err) {
          console.error(`[rates] ${code} на ${date}: ${err.message}`);
          rates.set(key, null);
        }
      }),
    );
  }

  const result = plain.map((t) => {
    const cur = t.currency || base;
    const amount = Number(t.amount);
    if (cur === base) return { ...t, baseAmount: amount };
    const from = rates.get(`${cur}|${dateOf(t)}`);
    const to = rates.get(`${base}|${dateOf(t)}`);
    const baseAmount = from && to ? round2((amount * from) / to) : null;
    return { ...t, baseAmount };
  });

  return Array.isArray(input) ? result : result[0];
}

module.exports = { addBaseAmounts };