const { Op } = require("sequelize");
const { randomUUID } = require("node:crypto");
const { GENERATORS, STATUSES, TYPES, ReportError } = require("./contract");
const { parseParameters, parseRename, parseHistory, MAX_ID } = require("./validation");
const { prepareSources } = require("./sources");
const storage = require("./storage");
const { prepareFinancialSummary } = require("./financialSummary");
const { prepareTransactions } = require("./transactions");
const { prepareBudgetExecution } = require("./budgetExecution");
const { prepareDeposits } = require("./deposits");

function serialize(report) {
  const { preset, timeZone } = report.parameters.period;
  return {
    id: report.id, title: report.title, type: report.type, format: report.format,
    period: { preset, timeZone, from: report.periodStart, to: report.periodEnd },
    currency: report.currency,
    parameters: { filters: report.parameters.filters, content: report.parameters.content },
    status: report.status, fileSize: report.fileSize == null ? null : String(report.fileSize),
    createdAt: report.createdAt, updatedAt: report.updatedAt, completedAt: report.completedAt,
    error: report.status === STATUSES.FAILED ? "Не удалось сформировать отчёт." : null,
  };
}

function notFound() {
  return new ReportError(404, "REPORT_NOT_FOUND", "Отчёт не найден.");
}

function busy() {
  return new ReportError(409, "REPORT_PROCESSING", "Отчёт ожидает формирования или уже обрабатывается.");
}

function createReportService(models, rateService = require("../../utils/rateService")) {
  const { Report, sequelize } = models;

  async function getOwned(userId, id, transaction) {
    if (!/^[1-9]\d*$/.test(id) || Number(id) > MAX_ID) throw notFound();
    const report = await Report.findOne({
      where: { id: Number(id), userId },
      ...(transaction ? { transaction, lock: transaction.LOCK.UPDATE } : {}),
    });
    if (!report) throw notFound();
    return report;
  }

  async function prepareData(userId, definition) {
    const strategies = {
      [TYPES.FINANCIAL_SUMMARY]: prepareFinancialSummary,
      [TYPES.TRANSACTIONS]: prepareTransactions,
      [TYPES.BUDGET_EXECUTION]: prepareBudgetExecution,
      [TYPES.DEPOSITS]: prepareDeposits,
    };
    return strategies[definition.type](models, rateService, userId, definition);
  }

  async function generate(userId, body) {
    const definition = await prepareSources(models, userId, parseParameters(body));
    const generator = GENERATORS[definition.format];
    if (!generator.render) {
      throw new ReportError(501, "REPORT_GENERATION_UNAVAILABLE", "Формирование отчётов в этом формате пока недоступно.");
    }
    const key = randomUUID();
    storage.resolveKey(key);
    const { title, type, format, currency, period, filters, content } = definition;
    const report = await Report.create({
      userId, title, type, format, currency, periodStart: period.from, periodEnd: period.to,
      parameters: { period: { preset: period.preset, timeZone: period.timeZone }, filters, content },
      status: STATUSES.PROCESSING,
    });
    let written = false;
    try {
      const data = await prepareData(userId, definition);
      const buffer = await generator.render(data, content);
      await storage.writeFile(key, buffer);
      written = true;
      await report.update({ status: STATUSES.COMPLETED, fileKey: key, fileSize: buffer.length, completedAt: new Date(), errorMessage: null });
    } catch (error) {
      if (written) {
        try { await storage.removeFile(key); } catch (cleanupError) { console.error("Report file cleanup failed", { reportId: report.id, code: cleanupError.code }); }
      }
      if (!(error instanceof ReportError)) {
        console.error("Report generation failed", { reportId: report.id, code: error.code });
      }
      await report.update({ status: STATUSES.FAILED, errorMessage: "Не удалось сформировать отчёт.", completedAt: new Date() });
      if (error instanceof ReportError) throw error;
    }
    return serialize(report);
  }

  return {
    create(userId, body) {
      return generate(userId, body);
    },

    async history(userId, query) {
      const { page, limit, direction, type, format, status, search } = parseHistory(query);
      const where = { userId };
      if (type) where.type = type;
      if (format) where.format = format;
      if (status) where.status = status;
      if (search) where.title = { [Op.iLike]: `%${search.replace(/[\\%_]/g, "\\$&")}%` };
      const { count, rows } = await Report.findAndCountAll({
        where, limit, offset: (page - 1) * limit, order: [["createdAt", direction], ["id", direction]],
      });
      return { items: rows.map(serialize), page, limit, total: count };
    },

    async get(userId, id) {
      return serialize(await getOwned(userId, id));
    },

    rename(userId, id, body) {
      return sequelize.transaction(async (transaction) => {
        const report = await getOwned(userId, id, transaction);
        await report.update({ title: parseRename(body) }, { transaction });
        return serialize(report);
      });
    },

    async remove(userId, id) {
      const fileKey = await sequelize.transaction(async (transaction) => {
        const report = await getOwned(userId, id, transaction);
        if (report.status === STATUSES.PROCESSING) throw busy();
        if (report.fileKey) storage.resolveKey(report.fileKey);
        await report.destroy({ transaction });
        return report.fileKey;
      });
      // Remove the private object after commit to keep existing files intact on a DB rollback.
      if (fileKey) {
        try {
          await storage.removeFile(fileKey);
        } catch (error) {
          console.error("Report file cleanup failed", { reportId: id, code: error.code });
        }
      }
    },

    async regenerate(userId, id) {
      const report = await getOwned(userId, id);
      if (report.status === STATUSES.PENDING || report.status === STATUSES.PROCESSING) throw busy();
      const { title, type, format, currency, period, parameters } = serialize(report);
      return generate(userId, { title, type, format, currency, period, ...parameters });
    },

    async previewParameters(userId, body) {
      const definition = await prepareSources(models, userId, parseParameters(body));
      return prepareData(userId, definition);
    },

    async file(userId, id, inline) {
      const report = await getOwned(userId, id);
      if (report.status !== STATUSES.COMPLETED) {
        throw new ReportError(409, "REPORT_FILE_NOT_READY", "Для этого отчёта нет готового файла.");
      }
      const format = GENERATORS[report.format];
      if (inline && !format.inline) {
        throw new ReportError(501, "REPORT_PREVIEW_UNAVAILABLE", "Предпросмотр доступен только для PDF.");
      }
      const path = await storage.findFile(report.fileKey);
      const name = report.title.replace(/[\\/:*?"<>|]/g, "_");
      return { path, name: `${name}.${format.extension}`, contentType: format.contentType, format: report.format };
    },
  };
}

module.exports = { createReportService };
