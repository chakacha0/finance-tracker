const ExcelJS = require("exceljs");

const rowLimit = 25;

async function tablePreview(path, format) {
  const workbook = new ExcelJS.Workbook();
  if (format === "CSV") {
    await workbook.csv.readFile(path, {
      sheetName: "Операции",
      map: (value) => value,
      parserOptions: { maxRows: rowLimit + 2 },
    });
  } else {
    await workbook.xlsx.readFile(path);
  }

  const sheets = workbook.worksheets.map((sheet) => {
    const readRow = (number) => {
      const row = sheet.getRow(number);
      return Array.from({ length: sheet.columnCount }, (_, index) => row.getCell(index + 1).text);
    };
    const rowCount = Math.max(0, sheet.rowCount - 1);
    return {
      name: sheet.name,
      headers: readRow(1),
      rows: Array.from({ length: Math.min(rowLimit, rowCount) }, (_, index) => readRow(index + 2)),
      truncated: rowCount > rowLimit,
    };
  });
  return { sheets, rowLimit };
}

module.exports = { tablePreview };
