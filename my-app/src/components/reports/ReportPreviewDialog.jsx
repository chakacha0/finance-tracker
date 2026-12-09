import { useEffect, useRef, useState } from "react";
import { downloadReport, fetchReportPreview } from "../../api/reports";

function TablePreview({ data }) {
  const [selected, setSelected] = useState(0);
  const sheet = data.sheets[selected];
  if (!sheet) return <p>В документе нет таблиц.</p>;

  return (
    <>
      {data.sheets.length > 1 && (
        <label>Лист
          <select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
            {data.sheets.map(({ name }, index) => <option key={name} value={index}>{name}</option>)}
          </select>
        </label>
      )}
      {sheet.truncated && <p role="status">Показаны только первые {data.rowLimit} строк. Скачайте файл, чтобы увидеть остальные.</p>}
      {!sheet.rows.length ? <p>В таблице нет строк данных.</p> : (
        <div className="reports-document-scroll" tabIndex={0} role="region" aria-label={sheet.name}>
          <table className="reports-document-table" aria-label={sheet.name}>
            <thead>
              <tr>{sheet.headers.map((value, index) => <th key={index} scope="col">{value}</th>)}</tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, index) => (
                <tr key={index}>{row.map((value, column) => <td key={column}>{value}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function ReportPreviewDialog({ report, onClose }) {
  const dialog = useRef(null);
  const downloading = useRef(false);
  const [preview, setPreview] = useState(null);
  const [pendingDownload, setPendingDownload] = useState(false);
  const [downloadError, setDownloadError] = useState(null);

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let url;
    fetchReportPreview(report, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      if (report.format === "PDF") {
        if (data.type !== "application/pdf") throw new Error("Сервер не вернул PDF.");
        url = URL.createObjectURL(data);
        setPreview({ url });
      } else {
        setPreview({ data });
      }
    }).catch((error) => {
      if (!controller.signal.aborted) setPreview({ error: error.message });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [report]);

  async function download() {
    if (downloading.current) return;
    downloading.current = true;
    setPendingDownload(true);
    setDownloadError(null);
    try {
      await downloadReport(report);
    } catch (error) {
      setDownloadError(error.message);
    } finally {
      downloading.current = false;
      setPendingDownload(false);
    }
  }

  return (
    <dialog className="reports-dialog reports-document-dialog" ref={dialog} onClose={onClose}
      aria-labelledby="report-document-title">
      <header className="reports-setup-header">
        <h2 id="report-document-title">{report.title}</h2>
      </header>
      <div className="reports-document-body">
        {!preview && <p role="status">Загружаем документ…</p>}
        {preview?.error && <p className="reports-field-error" role="alert">Не удалось открыть документ. {preview.error}</p>}
        {preview?.url && (navigator.pdfViewerEnabled === false
          ? <p>В этом браузере нет встроенного просмотра PDF. Документ можно скачать.</p>
          : <iframe className="reports-document-pdf" title={report.title} src={preview.url} />)}
        {preview?.data && <TablePreview data={preview.data} />}
      </div>
      <footer className="reports-setup-footer">
        {downloadError && <p className="reports-field-error" role="alert">{downloadError}</p>}
        <div className="reports-setup-actions">
          <button type="button" className="reports-button" onClick={onClose}>Закрыть</button>
          <button type="button" className="reports-button reports-primary" onClick={download} disabled={pendingDownload}>
            {pendingDownload ? "Загружаем файл…" : "Скачать файл"}
          </button>
        </div>
      </footer>
    </dialog>
  );
}
