const fs = require("node:fs/promises");
const path = require("node:path");
const { ReportError } = require("./contract");

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function resolveKey(key) {
  if (typeof key !== "string" || !UUID.test(key)) {
    throw new ReportError(404, "REPORT_FILE_NOT_FOUND", "Файл отчёта не найден.");
  }
  const directory = process.env.REPORT_STORAGE_DIR;
  if (!directory || !path.isAbsolute(directory)) {
    throw new ReportError(503, "REPORT_STORAGE_UNAVAILABLE", "Хранилище отчётов недоступно.");
  }
  return path.join(directory, key.toLowerCase());
}

async function findFile(key) {
  const file = resolveKey(key);
  try {
    if ((await fs.lstat(file)).isFile()) return file;
  } catch (error) {
    if (!["ENOENT", "ENOTDIR"].includes(error.code)) throw error;
  }
  throw new ReportError(404, "REPORT_FILE_NOT_FOUND", "Файл отчёта не найден.");
}

async function removeFile(key) {
  try {
    await fs.unlink(resolveKey(key));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function writeFile(key, contents) {
  const file = resolveKey(key);
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const handle = await fs.open(file, "wx", 0o600);
  try {
    await handle.writeFile(contents);
    await handle.close();
  } catch (error) {
    await handle.close().catch(() => {});
    await fs.unlink(file).catch(() => {});
    throw error;
  }
}

module.exports = { findFile, removeFile, resolveKey, writeFile };
