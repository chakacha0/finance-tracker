/** @typedef {'overview' | 'operations' | 'budget' | 'deposits'} ReportType */
/** @typedef {'PDF' | 'XLSX' | 'CSV'} ReportFormat */
/** @typedef {'BYN' | 'USD' | 'EUR' | 'RUB'} Currency */
/** @typedef {'week' | 'lastWeek' | 'month' | 'lastMonth' | 'quarter' | 'year' | 'lastYear' | 'all' | 'custom'} PeriodPreset */
/** @typedef {'charts' | 'tables' | 'comparison' | 'insights' | 'forecast'} ContentOption */
/** @typedef {'income' | 'expense' | 'transfer'} OperationType */
/** @typedef {'active' | 'closed'} DepositStatus */
/** @typedef {{customTitle: string | null, preset: PeriodPreset, from: string, to: string, currency: Currency,
 * format: ReportFormat, accountIds: number[], categoryIds: number[], subcategoryIds: number[], budgetIds: number[],
 * depositIds: number[], operationType: OperationType | '', minAmount: string, maxAmount: string, exceededOnly: boolean,
 * depositCurrency: Currency | '', depositStatus: DepositStatus | '', content: Record<ContentOption, boolean>}} ReportDraft */
/** @typedef {{preset: PeriodPreset, from: string | null, to: string | null, timeZone: string}} ReportPeriod */
/** @typedef {{title: string, period: ReportPeriod, currency: Currency, content: Record<ContentOption, boolean>}} CommonParameters */
/** @typedef {CommonParameters & (
 *   {type: 'overview', format: 'PDF' | 'XLSX', filters: {accountIds: number[]}} |
 *   {type: 'operations', format: ReportFormat, filters: {accountIds: number[], categoryIds: number[], subcategoryIds: number[], operationType: OperationType | null, minAmount: number | null, maxAmount: number | null}} |
 *   {type: 'budget', format: 'PDF' | 'XLSX', filters: {budgetIds: number[], categoryIds: number[], exceededOnly: boolean}} |
 *   {type: 'deposits', format: 'PDF' | 'XLSX', filters: {depositIds: number[], currency: Currency | null, status: DepositStatus | null}}
 * )} ReportParameters */

export const periods = [
  ["week", "Текущая неделя"], ["lastWeek", "Прошлая неделя"],
  ["month", "Текущий месяц"], ["lastMonth", "Прошлый месяц"],
  ["quarter", "Текущий квартал"], ["year", "Текущий год"], ["lastYear", "Прошлый год"],
  ["all", "Всё время"], ["custom", "Произвольный период"],
];

export const contentLabels = {
  charts: "Включить графики и диаграммы",
  tables: "Включить детализированные таблицы",
  comparison: "Включить сравнение с предыдущим периодом",
  insights: "Включить автоматические финансовые выводы",
  forecast: "Включить прогнозируемую доходность",
};

export const operationTypes = { income: "Доход", expense: "Расход", transfer: "Перевод" };
export const depositStatuses = { active: "Активный", closed: "Закрытый" };

export const requiredContent = {
  overview: "Обязательные показатели: остатки по счетам, доходы и расходы.",
  operations: "Обязательные данные: даты, типы и суммы операций.",
  budget: "Обязательные показатели: лимиты, фактические расходы и отклонения.",
  deposits: "Обязательные показатели: суммы вкладов и полученные проценты.",
};

const contentByType = {
  overview: ["charts", "tables", "comparison", "insights"],
  operations: ["charts", "tables", "comparison"],
  budget: ["charts", "tables", "comparison", "insights"],
  deposits: ["charts", "tables", "insights", "forecast"],
};

export function visibleContent(type, format, preset) {
  if (format === "CSV") return ["tables"];
  return contentByType[type].filter((option) => option !== "comparison" || preset !== "all");
}

/** @param {Currency} currency @returns {ReportDraft} */
export function initialDraft(currency) {
  return {
    customTitle: null, preset: "month", from: "", to: "", currency, format: "PDF",
    accountIds: [], categoryIds: [], subcategoryIds: [], budgetIds: [], depositIds: [],
    operationType: "", minAmount: "", maxAmount: "", exceededOnly: false,
    depositCurrency: "", depositStatus: "",
    content: { charts: true, tables: true, comparison: false, insights: false, forecast: false },
  };
}

const calendarDate = (year, month, day) => new Date(Date.UTC(year, month, day));
const dateKey = (date) => date.toISOString().slice(0, 10);
const fromKey = (key) => new Date(`${key}T00:00:00Z`);
const isDateKey = (key) => /^\d{4}-\d{2}-\d{2}$/.test(key) && !key.startsWith("0000") &&
  Number.isFinite(fromKey(key).getTime()) && dateKey(fromKey(key)) === key;

/** @param {PeriodPreset} preset @param {string} from @param {string} to @param {Date} today @returns {ReportPeriod} */
export function getPeriod(preset, from, to, today, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  if (preset === "all") return { preset, from: null, to: null, timeZone };
  if (preset === "custom") return { preset, from: from || null, to: to || null, timeZone };

  // Gregorian arithmetic on date-only values avoids clock changes when crossing DST.
  // This anchor is first resolved in the user's time zone, never in the server's time zone.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(today);
  const calendar = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
  const { year, day } = calendar;
  const month = calendar.month - 1;
  const quarter = month - month % 3;
  const monday = day - (calendarDate(year, month, day).getUTCDay() + 6) % 7;
  const ranges = {
    week: [calendarDate(year, month, monday), calendarDate(year, month, monday + 6)],
    lastWeek: [calendarDate(year, month, monday - 7), calendarDate(year, month, monday - 1)],
    month: [calendarDate(year, month, 1), calendarDate(year, month + 1, 0)],
    lastMonth: [calendarDate(year, month - 1, 1), calendarDate(year, month, 0)],
    quarter: [calendarDate(year, quarter, 1), calendarDate(year, quarter + 3, 0)],
    year: [calendarDate(year, 0, 1), calendarDate(year, 12, 0)],
    lastYear: [calendarDate(year - 1, 0, 1), calendarDate(year - 1, 12, 0)],
  };
  const [start, end] = ranges[preset];
  return { preset, from: dateKey(start), to: dateKey(end), timeZone };
}

const shortDate = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
});
const monthName = new Intl.DateTimeFormat("ru-RU", { month: "long", timeZone: "UTC" });

export function describePeriod(period) {
  if (period.preset === "all") return "За всё время, без ограничения по датам";
  if (!isDateKey(period.from ?? "") || !isDateKey(period.to ?? "") || period.from > period.to) return "";
  return `${shortDate.format(fromKey(period.from))} — ${shortDate.format(fromKey(period.to))}`;
}

export function defaultTitle(title, period) {
  const { preset, from } = period;
  if (preset === "all") return `${title} — всё время`;
  const range = describePeriod(period);
  if (!range) return title;
  const year = from.slice(0, 4);
  if (preset === "month" || preset === "lastMonth") return `${title} — ${monthName.format(fromKey(from))} ${year}`;
  if (preset === "year" || preset === "lastYear") return `${title} — ${year}`;
  if (preset === "quarter") return `${title} — ${Math.ceil(Number(from.slice(5, 7)) / 3)} квартал ${year}`;
  return `${title} — ${range}`;
}

function parseAmount(value) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return /^\d+(?:[.,]\d{1,2})?$/.test(trimmed) ? Number(trimmed.replace(",", ".")) : NaN;
}

export function validateSetup(type, draft, title, period) {
  const errors = {};
  if (!title.trim()) errors.title = "Введите название отчёта.";
  else if (title.trim().length > 160 || /\p{Cc}/u.test(title)) {
    errors.title = "Название должно содержать до 160 символов без управляющих знаков.";
  }
  if (type !== "operations" && draft.format === "CSV") errors.format = "CSV доступен только для отчёта по операциям.";
  if (period.preset === "custom") {
    if (!isDateKey(draft.from) || !isDateKey(draft.to)) errors.period = "Укажите корректные даты начала и окончания.";
    else if (draft.from > draft.to) errors.period = "Дата начала должна быть раньше даты окончания или совпадать с ней.";
  }
  if (type === "operations") {
    const min = parseAmount(draft.minAmount);
    const max = parseAmount(draft.maxAmount);
    if ([min, max].some((amount) => amount !== null && !Number.isFinite(amount))) {
      errors.amount = "Введите неотрицательные суммы с точностью до двух знаков после запятой.";
    } else if (min !== null && max !== null && min > max) {
      errors.amount = "Минимальная сумма должна быть не больше максимальной.";
    }
  }
  return errors;
}

/** Build the JSON request from a validated draft. Empty ID arrays mean no restriction.
 * @param {ReportType} type @param {ReportDraft} draft @param {string} title @param {ReportPeriod} period
 * @returns {ReportParameters}
 */
export function toReportParameters(type, draft, title, period) {
  const visible = visibleContent(type, draft.format, draft.preset);
  /** @param {ContentOption} key */
  const enabled = (key) => visible.includes(key) && draft.content[key];
  const content = {
    charts: enabled("charts"), tables: enabled("tables"), comparison: enabled("comparison"),
    insights: enabled("insights"), forecast: enabled("forecast"),
  };
  const common = { title: title.trim(), period, currency: draft.currency, content };
  const { accountIds, categoryIds, subcategoryIds, operationType, minAmount, maxAmount,
    budgetIds, exceededOnly, depositIds, depositCurrency, depositStatus } = draft;
  if (type === "operations") {
    return { ...common, type, format: draft.format, filters: {
      accountIds, categoryIds, subcategoryIds, operationType: operationType || null,
      minAmount: parseAmount(minAmount), maxAmount: parseAmount(maxAmount),
    } };
  }
  const format = draft.format;
  if (format === "CSV") throw new RangeError("CSV доступен только для отчёта по операциям.");
  switch (type) {
    case "overview": return { ...common, type, format, filters: { accountIds } };
    case "budget": return { ...common, type, format, filters: { budgetIds, categoryIds, exceededOnly } };
    case "deposits": return { ...common, type, format, filters: { depositIds, currency: depositCurrency || null, status: depositStatus || null } };
  }
}
