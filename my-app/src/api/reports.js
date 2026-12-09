import api from "./client";

export async function createReport(parameters) {
  const { data } = await api.post("/reports", parameters, { timeout: 120000 });
  return data;
}

export async function fetchReports(params, signal) {
  const { data } = await api.get("/reports", { params, signal });
  return data;
}

export function renameReport(id, title) {
  return api.patch(`/reports/${id}`, { title });
}

export function deleteReport(id) {
  return api.delete(`/reports/${id}`);
}

export async function regenerateReport(id) {
  const { data } = await api.post(`/reports/${id}/regenerate`, undefined, { timeout: 120000 });
  return data;
}

export async function fetchReportPreview(report, signal) {
  const { data } = await api.get(`/reports/${report.id}/preview`, {
    responseType: report.format === "PDF" ? "blob" : "json",
    signal,
  });
  return data;
}

function downloadName(disposition, report) {
  const encoded = /(?:^|;)\s*filename\*=UTF-8''([^;]+)/i.exec(disposition ?? "");
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      // Fall back to the quoted name if the extended value is malformed.
    }
  }
  const quoted = /(?:^|;)\s*filename="((?:[^"\\]|\\.)*)"/i.exec(disposition ?? "");
  return quoted?.[1].replace(/\\(.)/g, "$1")
    ?? `${report.title.replace(/[\\/:*?"<>|]/g, "_")}.${report.format.toLowerCase()}`;
}

export async function downloadReport(report) {
  const { data, headers } = await api.get(`/reports/${report.id}/download`, {
    responseType: "blob",
    timeout: 120000,
  });
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = downloadName(headers["content-disposition"], report);
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
