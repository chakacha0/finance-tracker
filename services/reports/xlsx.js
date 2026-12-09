const ExcelJS = require("exceljs");

const money = "#,##0.00;[Red]-#,##0.00";

const percent = '0.00"%"';
const column = (header, width, numFmt) => ({ header, width, numFmt });
const monetary = (header, width = 21) => column(header, width, money);
const percentage = (header) => column(header, 19, percent);

function sheet(workbook, name, columns, rows) {
  const ws = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map(({ header, width, numFmt }) => ({
    header, width, ...(numFmt ? { style: { numFmt } } : {}),
  }));
  for (const values of rows) {
    ws.addRow(values.map((value) => typeof value === "number" || typeof value === "string" ? value : null));
  }
  const header = ws.getRow(1);
  header.height = 24;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF6D3FC0" } };
    cell.alignment = { vertical: "middle" };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: ws.rowCount, column: columns.length } };
  return ws;
}

function summary(workbook, data, options, metrics) {
  const { period } = data;
  const rows = [
    ["Название", data.title],
    ["Период", period.from ? `${period.from} — ${period.to}` : "Всё время"],
    ["Сформирован", new Date().toLocaleDateString("ru-RU", { timeZone: period.timeZone })],
    ["Валюта отчёта", data.currency],
  ];
  if (data.periodApplied === false) rows.push(["Снимок на дату", data.asOf], ["Примечание", "Период не применяется к снимку."]);
  rows.push(...metrics);
  if (options.insights) for (const insight of data.insights ?? []) rows.push(["Вывод", insight]);
  const ws = sheet(workbook, "Сводка", [column("Показатель", 41), column("Значение", 72)], rows);
  rows.forEach(([, , numFmt], index) => {
    const cell = ws.getCell(index + 2, 2);
    if (numFmt) cell.numFmt = numFmt;
    if (cell.value == null) cell.value = "Нет данных";
    cell.alignment = { wrapText: true, vertical: "top" };
  });
}

function financialSummary(workbook, data, options) {
  const m = data.metrics;
  summary(workbook, data, options, [
    ["Доходы", m.income, money], ["Расходы", m.expense, money], ["Чистый поток", m.netFlow, money],
    ["Норма сбережений", m.savingsRate, percent], ["Операций", m.operationCount],
    ["Доходов без курса", m.missing.income], ["Расходов без курса", m.missing.expense],
  ]);
  if (options.tables) {
    for (const [name, rows] of [["Доходы", data.incomeCategories], ["Расходы", data.expenseCategories]]) {
      if (rows.length) sheet(workbook, name, [column("Категория", 36), monetary("Сумма"), percentage("Доля")],
        rows.map((row) => [row.name, row.amount, row.percent]));
    }
  }
  if (options.charts && data.dynamics.length) {
    sheet(workbook, "Динамика", [
      column("Месяц", 15), monetary("Доходы"), monetary("Расходы"),
      column("Доходов без курса", 23), column("Расходов без курса", 23),
    ], data.dynamics.map((row) => [row.month, row.income, row.expense, row.missing.income, row.missing.expense]));
  }
  const previous = data.comparison;
  if (options.comparison && previous) {
    sheet(workbook, "Сравнение", [
      column("Показатель", 24), column("Предыдущий период", 29), monetary("За период"),
      monetary("За предыдущий период", 27), monetary("Изменение"), column("Без курса ранее", 21),
    ], [
      ["Доходы", `${previous.period.from} — ${previous.period.to}`, m.income, previous.income, previous.incomeChange, previous.missing.income],
      ["Расходы", `${previous.period.from} — ${previous.period.to}`, m.expense, previous.expense, previous.expenseChange, previous.missing.expense],
    ]);
  }
}

const operationLabels = { income: "Доход", expense: "Расход", transfer: "Перевод" };

function transactions(workbook, data, options) {
  const m = data.metrics;
  summary(workbook, data, options, [
    ["Операций", m.operationCount], ["Доходы", m.income, money],
    ["Расходы", m.expense, money], ["Разница", m.netFlow, money],
    ["Доходов без курса", m.missing.income], ["Расходов без курса", m.missing.expense],
  ]);
  sheet(workbook, "Операции", [
    column("Дата", 14), column("Тип", 15), column("Описание", 38), column("Категория", 28),
    column("Счёт", 26), monetary("Сумма"), column("Валюта", 12), monetary("В валюте отчёта"),
    column("Счёт назначения", 26), monetary("Зачислено"), column("Валюта зачисления", 22), column("Комментарий", 38),
  ], data.operations.map((row) => [
    row.date, operationLabels[row.type], row.name, row.category, row.account?.name, row.amount, row.currency,
    row.baseAmount, row.destinationAccount?.name, row.destinationAmount, row.destinationCurrency, row.comment,
  ]));
}

function budgetExecution(workbook, data, options) {
  const m = data.metrics;
  summary(workbook, data, options, [
    ["План", m.planned, money], ["Фактические расходы", m.actual, money],
    ["Остаток", m.remaining, money], ["Использование", m.utilization, percent],
    ["Превышено бюджетов", m.exceededCount],
    ["Основание плана", data.planBasis === "current_month_snapshot" ? "Текущий снимок месячных лимитов" : "Исторические лимиты недоступны"],
  ]);
  if (options.tables && data.budgets.length) sheet(workbook, "Бюджеты", [
    column("Название", 27), column("Категория", 27), monetary("План"), monetary("Расходы"), monetary("Остаток"),
    percentage("Использование"), column("Превышение", 19), column("Расходов без курса", 23),
  ], data.budgets.map((row) => [
    row.name, row.category, row.planned, row.actual, row.remaining, row.utilization,
    row.exceeded == null ? null : row.exceeded ? "Да" : "Нет", row.missingRates,
  ]));
}

function deposits(workbook, data, options) {
  const m = data.metrics;
  const metrics = [
    ["Активных вкладов", m.activeCount], ["Размещено", m.placedAmount, money],
    ["Заработанные проценты", m.accruedInterest, money], ["Выплачено на счета", m.paidInterest, money],
  ];
  if (options.forecast) metrics.push(["Прогноз процентов к концу срока", m.projectedTotalInterest, money]);
  summary(workbook, data, options, metrics);
  if (options.tables && data.deposits.length) sheet(workbook, "Вклады", [
    column("Название", 28), column("Банк", 26), monetary("Сумма"), column("Валюта", 12),
    percentage("Ставка годовых"), column("Открыт", 15), column("Окончание", 15), column("Статус", 15),
    monetary("Заработано"), monetary("Выплачено"), ...(options.forecast ? [monetary("Прогноз процентов", 24)] : []),
  ], data.deposits.map((row) => [
    row.name, row.bank, row.amount, row.currency, row.annualRate, row.startDate, row.endDate,
    row.status === "active" ? "Активен" : "Закрыт", row.accruedInterest, row.paidInterest,
    ...(options.forecast ? [row.projectedTotalInterest] : []),
  ]));
}

const writers = {
  FINANCIAL_SUMMARY: financialSummary,
  TRANSACTIONS: transactions,
  BUDGET_EXECUTION: budgetExecution,
  DEPOSITS: deposits,
};

async function renderXlsx(data, options = {}) {
  const workbook = new ExcelJS.Workbook();
  writers[data.type](workbook, data, options);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

module.exports = { renderXlsx };
