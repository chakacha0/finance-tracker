// Курсы валют Нацбанка РБ + пересчёт сумм.
// Все курсы хранятся относительно BYN: rate = сколько BYN стоит 1 единица валюты.
// Курс на дату запрашивается у НБ РБ один раз и кэшируется в таблице ExchangeRates.

const { Op } = require("sequelize");

const BASE = "BYN";
const NBRB_URL = "https://api.nbrb.by/exrates/rates";
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const todayStr = () => new Date().toISOString().slice(0, 10);

// Дата в виде "YYYY-MM-DD": из базы она может прийти и объектом Date, и строкой с временем
function normalizeDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

class RateError extends Error {}

// Запрос одного курса у НБ РБ. Возвращает число (BYN за 1 единицу валюты).
// fetchImpl можно подменить в тестах.
async function fetchRateFromNbrb(code, date, fetchImpl = fetch) {
  const url = `${NBRB_URL}/${code}?parammode=2&ondate=${date}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new RateError(`НБ РБ вернул ${res.status} для ${code} на ${date}`);
  const data = await res.json();
  const official = Number(data.Cur_OfficialRate);
  const scale = Number(data.Cur_Scale) || 1;
  if (!Number.isFinite(official) || official <= 0) {
    throw new RateError(`Некорректный курс ${code} на ${date}`);
  }
  return official / scale; // у RUB номинал 100
}

// Фабрика сервиса: models — { ExchangeRate }, fetchImpl — для тестов
function createRateService({ ExchangeRate }, fetchImpl = fetch) {
  const memory = new Map(); // "USD|2026-11-17" -> rate

  async function getRate(code, dateInput) {
    if (code === BASE) return 1;
    let date = normalizeDate(dateInput) || todayStr();
    if (date > todayStr()) date = todayStr(); // будущих курсов нет

    const key = `${code}|${date}`;
    if (memory.has(key)) return memory.get(key);

    const cached = await ExchangeRate.findOne({ where: { currency: code, date } });
    if (cached) {
      const v = Number(cached.rate);
      memory.set(key, v);
      return v;
    }

    try {
      const rate = await fetchRateFromNbrb(code, date, fetchImpl);
      await ExchangeRate.findOrCreate({
        where: { currency: code, date },
        defaults: { rate },
      });
      memory.set(key, rate);
      return rate;
    } catch (err) {
      // НБ недоступен: берём ближайший ранее сохранённый курс
      const fallback = await ExchangeRate.findOne({
        where: { currency: code, date: { [Op.lte]: date } },
        order: [["date", "DESC"]],
      });
      if (fallback) return Number(fallback.rate);
      throw new RateError(`Не удалось получить курс ${code} на ${date}: ${err.message}`);
    }
  }

  // amount из валюты from в валюту to по курсу на дату
  async function convert(amount, from, to, date) {
    const value = Number(amount);
    if (from === to) return round2(value);
    const [rFrom, rTo] = await Promise.all([getRate(from, date), getRate(to, date)]);
    return round2((value * rFrom) / rTo);
  }

  return { getRate, convert };
}

module.exports = { createRateService, fetchRateFromNbrb, normalizeDate, RateError, BASE };