const TYPES = Object.freeze({
  FINANCIAL_SUMMARY: "FINANCIAL_SUMMARY",
  TRANSACTIONS: "TRANSACTIONS",
  BUDGET_EXECUTION: "BUDGET_EXECUTION",
  DEPOSITS: "DEPOSITS",
});

const STATUSES = Object.freeze({
  PENDING: "PENDING",
  PROCESSING: "PROCESSING",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
});

const GENERATORS = Object.freeze({
  PDF: { extension: "pdf", contentType: "application/pdf", inline: true, render: require("./pdf").renderPdf },
  XLSX: { extension: "xlsx", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", inline: false, render: require("./xlsx").renderXlsx },
  CSV: { extension: "csv", contentType: "text/csv; charset=utf-8", inline: false, render: require("./csv").renderCsv },
});

class ReportError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

module.exports = { TYPES, STATUSES, GENERATORS, ReportError };
