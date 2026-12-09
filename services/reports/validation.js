const { CURRENCIES } = require("../../utils/currencies");
const { TYPES, STATUSES, GENERATORS, ReportError } = require("./contract");

const TYPE_ALIASES = new Map([
  ["overview", TYPES.FINANCIAL_SUMMARY], ["operations", TYPES.TRANSACTIONS],
  ["budget", TYPES.BUDGET_EXECUTION], ["deposits", TYPES.DEPOSITS],
]);
const PERIODS = ["week", "lastWeek", "month", "lastMonth", "quarter", "year", "lastYear", "all", "custom"];
const CONTENT = ["charts", "tables", "comparison", "insights", "forecast"];
const REPORT_CONTENT = {
  [TYPES.FINANCIAL_SUMMARY]: ["charts", "tables", "comparison", "insights"],
  [TYPES.TRANSACTIONS]: ["charts", "tables", "comparison"],
  [TYPES.BUDGET_EXECUTION]: ["charts", "tables", "comparison", "insights"],
  [TYPES.DEPOSITS]: ["charts", "tables", "insights", "forecast"],
};
const MAX_ID = 2_147_483_647;

function invalid(message) {
  throw new ReportError(400, "INVALID_REPORT_PARAMETERS", message);
}

function fields(value, allowed, label) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some((key) => !allowed.includes(key))) {
    invalid(`Некорректные поля: ${label}.`);
  }
  return value;
}

function parseTitle(value) {
  if (typeof value !== "string" || /[\u0000-\u001f\u007f]/u.test(value)) invalid("Введите корректное название отчёта.");
  const title = value.trim();
  if (title.length < 1 || title.length > 160) invalid("Название отчёта должно содержать от 1 до 160 символов.");
  return title;
}

function parseType(value) {
  const type = TYPE_ALIASES.get(value) ?? value;
  if (!Object.values(TYPES).includes(type)) invalid("Неизвестный тип отчёта.");
  return type;
}

function parseFormat(value) {
  if (typeof value !== "string" || !Object.hasOwn(GENERATORS, value)) invalid("Недопустимый формат отчёта.");
  return value;
}

function choice(value, options, message) {
  if (value == null) return null;
  if (!options.includes(value)) invalid(message);
  return value;
}

function boolean(value) {
  if (value === undefined) return false;
  if (typeof value !== "boolean") invalid("Параметр должен быть логическим значением.");
  return value;
}

function ids(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 1000 || value.some((id) => !Number.isInteger(id) || id < 1 || id > MAX_ID)) {
    invalid("Фильтр должен содержать не более 1000 корректных идентификаторов.");
  }
  return [...new Set(value)];
}

function amount(value) {
  if (value == null) return null;
  if (!Number.isFinite(value) || value < 0 || !/^\d+(?:\.\d{1,2})?$/.test(String(value))) {
    invalid("Укажите неотрицательную сумму с точностью до двух знаков после запятой.");
  }
  return value;
}

function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parsePeriod(value) {
  const { preset, from, to, timeZone } = fields(value, ["preset", "from", "to", "timeZone"], "период");
  if (!PERIODS.includes(preset)) invalid("Выберите отчётный период.");
  if (typeof timeZone !== "string" || !/^[A-Za-z][A-Za-z0-9_+/-]{0,99}$/.test(timeZone)) invalid("Укажите часовой пояс отчётного периода.");
  try {
    new Intl.DateTimeFormat("ru", { timeZone });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    invalid("Укажите корректный часовой пояс отчётного периода.");
  }
  if (preset === "all") {
    if (from != null || to != null) invalid("Период «всё время» не принимает даты.");
    return { preset, from: null, to: null, timeZone };
  }
  if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) invalid("Проверьте даты начала и окончания отчётного периода.");
  // Persist the client's resolved calendar dates, including for relative presets.
  return { preset, from, to, timeZone };
}

function parseContent(value, type, format, preset) {
  const input = fields(value, CONTENT, "содержание");
  const visible = format === "CSV" ? ["tables"] : REPORT_CONTENT[type];
  return Object.fromEntries(CONTENT.map((key) => {
    const enabled = boolean(input[key]);
    if (enabled && (!visible.includes(key) || (preset === "all" && key === "comparison"))) {
      invalid("Выбранная настройка содержания недоступна для этого отчёта.");
    }
    return [key, enabled];
  }));
}

const FILTERS = {
  [TYPES.FINANCIAL_SUMMARY](value) {
    const input = fields(value, ["accountIds"], "фильтры счетов");
    return { accountIds: ids(input.accountIds) };
  },
  [TYPES.TRANSACTIONS](value) {
    const input = fields(value, ["accountIds", "categoryIds", "subcategoryIds", "operationType", "minAmount", "maxAmount"], "фильтры операций");
    const categoryIds = ids(input.categoryIds);
    const subcategoryIds = ids(input.subcategoryIds);
    const operationType = choice(input.operationType, ["income", "expense", "transfer"], "Неизвестный тип операции.");
    const minAmount = amount(input.minAmount);
    const maxAmount = amount(input.maxAmount);
    if (operationType === "transfer" && (categoryIds.length || subcategoryIds.length)) invalid("Фильтр категорий недоступен для переводов.");
    if (minAmount !== null && maxAmount !== null && minAmount > maxAmount) invalid("Минимальная сумма должна быть не больше максимальной.");
    return { accountIds: ids(input.accountIds), categoryIds, subcategoryIds, operationType, minAmount, maxAmount };
  },
  [TYPES.BUDGET_EXECUTION](value) {
    const input = fields(value, ["budgetIds", "categoryIds", "exceededOnly"], "фильтры бюджетов");
    return { budgetIds: ids(input.budgetIds), categoryIds: ids(input.categoryIds), exceededOnly: boolean(input.exceededOnly) };
  },
  [TYPES.DEPOSITS](value) {
    const input = fields(value, ["depositIds", "currency", "status"], "фильтры вкладов");
    return {
      depositIds: ids(input.depositIds),
      currency: choice(input.currency, CURRENCIES, "Недопустимая валюта вклада."),
      status: choice(input.status, ["active", "closed"], "Недопустимый статус вклада."),
    };
  },
};

function parseParameters(body) {
  const input = fields(body, ["title", "type", "format", "period", "currency", "filters", "content"], "параметры отчёта");
  const title = parseTitle(input.title);
  const type = parseType(input.type);
  const format = parseFormat(input.format);
  if (format === "CSV" && type !== TYPES.TRANSACTIONS) invalid("CSV доступен только для отчёта по операциям.");
  if (!CURRENCIES.includes(input.currency)) invalid("Недопустимая валюта отчёта.");
  const period = parsePeriod(input.period);
  const filters = FILTERS[type](input.filters === undefined ? {} : input.filters);
  const content = parseContent(input.content === undefined ? {} : input.content, type, format, period.preset);
  return { title, type, format, currency: input.currency, period, filters, content };
}

function parseRename(body) {
  return parseTitle(fields(body, ["title"], "название отчёта").title);
}

function queryInteger(value, fallback, max) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value) || Number(value) > max) invalid("Некорректные параметры пагинации.");
  return Number(value);
}

function parseHistory(query) {
  const { page, limit, sort, type, format, status, search } = fields(query, ["page", "limit", "sort", "type", "format", "status", "search"], "история отчётов");
  if (sort !== undefined && !["asc", "desc"].includes(sort)) invalid("Укажите сортировку asc или desc.");
  if (search !== undefined && (typeof search !== "string" || search.length > 160 || search.includes("\0"))) invalid("Некорректная поисковая строка.");
  return {
    page: queryInteger(page, 1, 1_000_000), limit: queryInteger(limit, 20, 100),
    direction: sort === "asc" ? "ASC" : "DESC",
    type: type === undefined ? null : parseType(type), format: format === undefined ? null : parseFormat(format),
    status: choice(status, Object.values(STATUSES), "Неизвестный статус отчёта."), search: search?.trim() || "",
  };
}

module.exports = { parseParameters, parseRename, parseHistory, MAX_ID };
