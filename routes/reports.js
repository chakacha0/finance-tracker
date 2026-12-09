const express = require("express");
const authMiddleware = require("../middleware/auth");
const models = require("../models");
const { ReportError } = require("../services/reports/contract");
const { createReportService } = require("../services/reports/service");
const { MAX_ID } = require("../services/reports/validation");
const { tablePreview } = require("../services/reports/tablePreview");

const router = express.Router();
const reports = createReportService(models);

router.use(authMiddleware, (req, res, next) => {
  const { id } = req.user ?? {};
  if (!Number.isInteger(id) || id < 1 || id > MAX_ID) {
    return res.status(401).json({ error: "Недействительный токен." });
  }
  res.set("Cache-Control", "private, no-store");
  next();
});

router.post("/", async (req, res) => {
  const report = await reports.create(req.user.id, req.body);
  res.status(201).json(report);
});

router.get("/", async (req, res) => {
  res.json(await reports.history(req.user.id, req.query));
});

router.post("/preview", async (req, res) => {
  res.json(await reports.previewParameters(req.user.id, req.body));
});

router.get("/:id", async (req, res) => {
  res.json(await reports.get(req.user.id, req.params.id));
});

function sendFile(inline) {
  return async (req, res, next) => {
    const file = await reports.file(req.user.id, req.params.id);
    if (inline && file.format !== "PDF") {
      return res.json(await tablePreview(file.path, file.format));
    }
    const done = (error) => {
      if (!error) return;
      if (res.headersSent) return next(error);
      res.removeHeader("Content-Disposition");
      res.removeHeader("Content-Type");
      if (error.code === "ENOENT" || error.status === 404) {
        return next(new ReportError(404, "REPORT_FILE_NOT_FOUND", "Файл отчёта не найден."));
      }
      if ([412, 416].includes(error.status)) {
        return next(new ReportError(error.status, "REPORT_FILE_REQUEST_INVALID", "Не удалось передать запрошенную часть файла."));
      }
      next(error);
    };

    res.set({ "Content-Type": file.contentType, "X-Content-Type-Options": "nosniff" });
    const options = { cacheControl: false, dotfiles: "deny" };
    if (inline) {
      res.set("Content-Disposition", "inline");
      res.sendFile(file.path, options, done);
    } else {
      res.set("Access-Control-Expose-Headers", "Content-Disposition");
      res.download(file.path, file.name, options, done);
    }
  };
}

router.get("/:id/download", sendFile(false));
router.get("/:id/preview", sendFile(true));

router.patch("/:id", async (req, res) => {
  res.json(await reports.rename(req.user.id, req.params.id, req.body));
});

router.delete("/:id", async (req, res) => {
  await reports.remove(req.user.id, req.params.id);
  res.status(204).end();
});

router.post("/:id/regenerate", async (req, res) => {
  const report = await reports.regenerate(req.user.id, req.params.id);
  res.status(201).json(report);
});

function reportErrors(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof ReportError) return res.status(error.status).json({ error: error.message, code: error.code });
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Некорректный JSON.", code: "INVALID_REPORT_PARAMETERS" });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ error: "Слишком большой запрос.", code: "REPORT_REQUEST_TOO_LARGE" });
  }
  next(error);
}

module.exports = { router, reportErrors };
