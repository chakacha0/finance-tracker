const headers = ["Дата", "Название операции", "Тип операции", "Категория", "Счёт", "Сумма", "Валюта", "Комментарий"];
const operationLabels = { income: "Доход", expense: "Расход", transfer: "Перевод" };
const formulaPrefix = /^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠\t\r\n]/u;

function cell(value) {
  if (value == null) return "";
  if (typeof value === "number") return String(value);
  const text = String(value);
  const literal = formulaPrefix.test(text) ? "'" + text : text;
  return '"' + literal.replace(/"/g, '""') + '"';
}

function renderCsv(data) {
  if (data.type !== "TRANSACTIONS") throw new Error("CSV requires a transactions report");
  const lines = [headers.map(cell).join(",")];
  for (const row of data.operations) {
    lines.push([
      row.date, row.name, operationLabels[row.type], row.category, row.account?.name,
      row.amount, row.currency, row.comment,
    ].map(cell).join(","));
  }
  // The UTF-8 BOM lets spreadsheet applications detect Cyrillic on direct open.
  return Buffer.from("\uFEFF" + lines.join("\r\n") + "\r\n", "utf8");
}

module.exports = { renderCsv };
