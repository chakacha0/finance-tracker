const PDFDocument = require("pdfkit");
const path = require("node:path");

const fontDir = path.join(path.dirname(require.resolve("dejavu-fonts-ttf/package.json")), "ttf");
const colors = { ink: "#271741", violet: "#6D3FC0", pale: "#F1EAFB", lime: "#C3E063", muted: "#675B77" };
const labels = { income: "Доход", expense: "Расход", transfer: "Перевод" };
const format = (v) => v == null ? "Нет данных" : typeof v === "number" ? v.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) : String(v);
const money = (v, currency) => v == null ? "Нет данных" : `${format(v)} ${currency || ""}`.trim();
const percent = (v) => v == null ? "Нет данных" : `${format(v)} %`;
const singleLine = (value) => value?.replace(/\s+/gu, " ").trim() ?? "";

function renderPdf(data, options = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 42, bufferPages: true, info: { Title: data.title } });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    try {
      doc.registerFont("regular", path.join(fontDir, "DejaVuSans.ttf"));
      doc.registerFont("bold", path.join(fontDir, "DejaVuSans-Bold.ttf"));
      doc.font("regular").fontSize(9).fillColor(colors.ink);
      const left = doc.page.margins.left;
      const width = doc.page.width - left - doc.page.margins.right;
      const bottom = () => doc.page.height - doc.page.margins.bottom - 24;
      function ensure(height) { if (doc.y + height > bottom()) doc.addPage(); }
      function text(value, size = 9, color = colors.ink) {
        doc.font("regular").fontSize(size).fillColor(color);
        const height = doc.heightOfString(String(value), { width });
        ensure(Math.min(height + 6, bottom() - doc.page.margins.top));
        doc.text(String(value), left, doc.y, { width });
      }
      function heading(value) {
        ensure(34);
        doc.moveDown(0.7).font("bold").fontSize(12).fillColor(colors.violet).text(value, left, doc.y, { width });
        doc.moveDown(0.3);
      }
      function table(headers, rows, ratios) {
        const widths = ratios.map((ratio) => ratio * width);
        const drawRow = (cells, header = false) => {
          doc.font(header ? "bold" : "regular").fontSize(header ? 8 : 8);
          const strings = cells.map((v) => format(v));
          const h = Math.max(19, ...strings.map((v, i) => doc.heightOfString(v, { width: widths[i] - 8 }) + 8));
          if (doc.y + h > bottom()) {
            doc.addPage();
            if (!header) drawRow(headers, true);
          }
          const y = doc.y;
          if (header) doc.rect(left, y, width, h).fill(colors.pale);
          let x = left;
          strings.forEach((v, i) => {
            doc.fillColor(colors.ink).font(header ? "bold" : "regular").fontSize(8)
              .text(v, x + 4, y + 4, { width: widths[i] - 8, lineBreak: true });
            x += widths[i];
          });
          doc.strokeColor("#DED5E8").lineWidth(0.4).moveTo(left, y + h).lineTo(left + width, y + h).stroke();
          doc.y = y + h;
        };
        ensure(50);
        drawRow(headers, true);
        if (!rows.length) drawRow(["Нет данных", ...headers.slice(1).map(() => "")]);
        for (const row of rows) drawRow(row);
      }
      function metrics(rows) { table(["Показатель", "Значение"], rows, [0.65, 0.35]); }
      function chart(title, rows) {
        heading(title);
        if (!rows.length) return text("Нет данных.");
        const max = Math.max(0, ...rows.flatMap((row) => row.values.filter((value) => typeof value === "number")));
        for (const row of rows) {
          ensure(42);
          text(row.label, 8);
          for (let i = 0; i < row.values.length; i++) {
            const value = row.values[i];
            const y = doc.y + 2;
            doc.rect(left, y, max && value != null ? Math.max(0, (width - 100) * value / max) : 0, 7).fill(i ? colors.lime : colors.violet);
            doc.font("regular").fontSize(8).fillColor(colors.ink).text(value == null ? "Нет данных" : format(value), left + width - 95, y - 1, { width: 95, lineBreak: false });
            doc.y = y + 11;
          }
        }
      }
      doc.font("bold").fontSize(20).fillColor(colors.ink).text(data.title, left, doc.y, { width });
      doc.moveDown(0.4);
      const period = data.period.from ? `${data.period.from} — ${data.period.to}` : "Всё время";
      text(`Период: ${period}   |   Валюта: ${data.currency}`, 9, colors.muted);
      text(`Дата формирования: ${new Date().toLocaleDateString("ru-RU", { timeZone: data.period.timeZone })}`, 9, colors.muted);
      if (data.periodApplied === false) text(`Текущий снимок на ${data.asOf}; период не применяется.`, 9, colors.muted);
      heading("Основные показатели");
      const m = data.metrics;
      if (data.type === "FINANCIAL_SUMMARY") {
        metrics([["Доходы", money(m.income, data.currency)], ["Расходы", money(m.expense, data.currency)], ["Чистый поток", money(m.netFlow, data.currency)], ["Норма сбережений", percent(m.savingsRate)], ["Операций", m.operationCount]]);
        if (m.missing.income || m.missing.expense) text(`Без курса: доходов — ${m.missing.income}, расходов — ${m.missing.expense}. Суммы неполные.`, 9, colors.muted);
        if (options.tables) for (const [title, rows] of [["Доходы по категориям", data.incomeCategories], ["Расходы по категориям", data.expenseCategories]]) { heading(title); table(["Категория", "Сумма", "Доля"], rows.map((r) => [r.name, money(r.amount, data.currency), percent(r.percent)]), [0.5, 0.3, 0.2]); }
        if (options.charts) chart("Динамика: доходы (фиолетовый), расходы (зелёный)", data.dynamics.map((r) => ({ label: r.month, values: [r.income, r.expense] })));
        if (options.comparison) { heading("Предыдущий период"); if (data.comparison) metrics([["Период", `${data.comparison.period.from} — ${data.comparison.period.to}`], ["Доходы", money(data.comparison.income, data.currency)], ["Расходы", money(data.comparison.expense, data.currency)]]); else text("Сравнение недоступно."); }
      } else if (data.type === "TRANSACTIONS") {
        metrics([["Операций", m.operationCount], ["Доходы", money(m.income, data.currency)], ["Расходы", money(m.expense, data.currency)], ["Разница", money(m.netFlow, data.currency)]]);
        if (m.missing.income || m.missing.expense) text(`Без курса: доходов — ${m.missing.income}, расходов — ${m.missing.expense}. Суммы неполные.`, 9, colors.muted);
        heading("Операции");
        table(["Дата / тип", "Описание / категория", "Счёт", "Сумма"], data.operations.map((r) => [
          `${format(r.date)}\n${labels[r.type] || r.type}`,
          [r.name, r.category, r.comment === r.name ? null : r.comment].map(singleLine).filter(Boolean).join("\n"),
          `${singleLine(r.account?.name) || "Нет данных"}${r.destinationAccount ? ` → ${singleLine(r.destinationAccount.name)}\n${money(r.destinationAmount, r.destinationCurrency)}` : ""}`,
          money(r.amount, r.currency || ""),
        ]), [0.18, 0.37, 0.25, 0.20]);
        if (options.charts || options.comparison) text("Дополнительная диаграмма или сравнение для этого отчёта недоступны.", 8, colors.muted);
      } else if (data.type === "BUDGET_EXECUTION") {
        metrics([["План", money(m.planned, data.currency)], ["Расходы", money(m.actual, data.currency)], ["Остаток", money(m.remaining, data.currency)], ["Использование", percent(m.utilization)], ["Превышено бюджетов", m.exceededCount]]);
        text(data.planBasis === "current_month_snapshot" ? "План — текущий снимок месячных лимитов." : "Исторические лимиты за период недоступны.", 8, colors.muted);
        if (options.tables) { heading("Бюджеты"); table(["Категория / превышение", "План", "Расход", "Остаток", "%"], data.budgets.map((r) => [`${r.name}\n${r.exceeded === null ? "Нет данных" : r.exceeded ? "Превышен" : "Не превышен"}`, money(r.planned, data.currency), money(r.actual, data.currency), money(r.remaining, data.currency), percent(r.utilization)]), [0.28, 0.18, 0.18, 0.2, 0.16]); }
        if (options.charts) chart("План (фиолетовый) и расходы (зелёный)", data.chart.map((r) => ({ label: r.name, values: [r.planned, r.actual] })));
      } else if (data.type === "DEPOSITS") {
        metrics([["Активные вклады", m.activeCount], ["Размещено", money(m.placedAmount, data.currency)], ["Заработанные проценты", money(m.accruedInterest, data.currency)], ["Выплачено на счета", money(m.paidInterest, data.currency)], ...(options.forecast ? [["Прогноз процентов к концу срока", money(m.projectedTotalInterest, data.currency)]] : [])]);
        text("Выплаты входят в заработанные проценты. Прогноз включает заработанные проценты.", 8, colors.muted);
        if (options.tables) { heading("Вклады"); table(["Вклад / банк", "Сумма / ставка", "Период / статус", "Проценты"], data.deposits.map((r) => [`${r.name}\n${r.bank || "Банк не указан"}`, `${money(r.amount, r.currency)}\n${percent(r.annualRate)}`, `${r.startDate} — ${r.endDate}\n${r.status === "active" ? "Активен" : "Закрыт"}`, `${money(r.accruedInterest, r.currency)}${options.forecast ? `\nПрогноз: ${money(r.projectedTotalInterest, r.currency)}` : ""}`]), [0.27, 0.23, 0.28, 0.22]); }
        if (options.charts) { heading("Вклады по валютам"); text("Каждая валюта показана отдельно; длины полос не сопоставимы.", 8, colors.muted); if (!data.distribution.length) text("Нет данных."); for (const r of data.distribution) { ensure(29); text(`${r.currency}: ${money(r.amount, r.currency)}`, 8); const y = doc.y + 2; doc.rect(left, y, width * 0.55, 6).fill(colors.violet); doc.y = y + 11; } }
      } else throw new Error("Unsupported report type");
      if (options.insights && data.insights?.length) { heading("Выводы"); data.insights.forEach((value) => text(`• ${value}`)); }
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        const margin = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc.font("regular").fontSize(8).fillColor(colors.muted).text(`Страница ${i + 1} из ${range.count}`, left, doc.page.height - 30, { width, align: "right", lineBreak: false });
        doc.page.margins.bottom = margin;
      }
      doc.end();
    } catch (error) { reject(error); doc.destroy(); }
  });
}

module.exports = { renderPdf };
