import { useEffect, useRef, useState } from "react";
import { deleteReport, downloadReport, fetchReports, regenerateReport, renameReport } from "../../api/reports";
import ReportIcon from "./ReportIcon";
import ReportPreviewDialog from "./ReportPreviewDialog";

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
});
const sizeFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
const formatIcons = { PDF: "file", XLSX: "spreadsheet", CSV: "csv" };
const statuses = { PENDING: "Ожидает", PROCESSING: "Формируется", COMPLETED: "Готов", FAILED: "Ошибка" };
const initialFilters = { search: "", type: "", format: "", sort: "desc", page: 1 };
const pageSize = 20;

function formatSize(bytes) {
  if (bytes == null) return "—";
  const size = Number(bytes);
  if (size < 1024) return `${sizeFormat.format(size)} Б`;
  if (size < 1024 ** 2) return `${sizeFormat.format(size / 1024)} КБ`;
  return `${sizeFormat.format(size / 1024 ** 2)} МБ`;
}

function RowActions({ report, busy, onAction }) {
  function choose(event, action) {
    const details = event.currentTarget.closest("details");
    details.open = false;
    details.querySelector("summary").focus();
    onAction(action);
  }

  const processing = report.status === "PROCESSING";
  return (
    <div className="reports-row-actions">
      <button type="button" className="reports-action" disabled={busy || report.status !== "COMPLETED"}
        title="Просмотреть" aria-label={`Просмотреть: ${report.title}`} onClick={() => onAction("preview")}>
        <ReportIcon name="view" />
      </button>
      <button type="button" className="reports-action" disabled={busy || report.status !== "COMPLETED"}
        title="Скачать" aria-label={`Скачать: ${report.title}`} onClick={() => onAction("download")}>
        <ReportIcon name="download" />
      </button>
      <details className="reports-row-menu" onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }} onKeyDown={(event) => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary").focus();
        }
      }}>
        <summary className="reports-action" title="Другие действия" aria-label={`Другие действия: ${report.title}`}>
          <ReportIcon name="more" />
        </summary>
        <div>
          <button type="button" disabled={busy} onClick={(event) => choose(event, "rename")}>Переименовать</button>
          <button type="button" disabled={busy || processing} onClick={(event) => choose(event, "delete")}>Удалить</button>
          <button type="button" disabled={busy || processing || report.status === "PENDING"}
            onClick={(event) => choose(event, "regenerate")}>Сформировать повторно</button>
        </div>
      </details>
    </div>
  );
}

function ReportRow({ report, typeTitle, busy, onAction }) {
  const { from, to } = report.period;
  const details = [
    ["Тип", typeTitle],
    ["Период", from && to ? `${dateFormat.format(new Date(from))} — ${dateFormat.format(new Date(to))}` : "Всё время"],
    ["Формат", report.format],
    ["Размер", formatSize(report.fileSize)],
    ["Создан", dateFormat.format(new Date(report.createdAt))],
    ["Статус", statuses[report.status] ?? report.status],
  ];
  return (
    <tr role="row">
      <th scope="row" role="rowheader">
        <div className="reports-file">
          <span className="reports-file-icon" data-format={report.format}>
            <ReportIcon name={formatIcons[report.format] ?? "file"} />
          </span>
          {report.title}
        </div>
      </th>
      {details.map(([label, value]) => (
        <td role="cell" key={label}>
          <span className="reports-cell-label" aria-hidden="true">{label}</span>
          {label === "Статус" ? <span className="reports-status" data-status={report.status} title={report.error ?? undefined}>{value}</span> : value}
        </td>
      ))}
      <td className="reports-actions-cell" role="cell">
        <RowActions report={report} busy={busy} onAction={(action) => onAction(action, report)} />
      </td>
    </tr>
  );
}

function ReportActionDialog({ action, report, busy, error, onSubmit, onClose }) {
  const dialog = useRef(null);
  const [title, setTitle] = useState(report.title);
  const deleting = action === "delete";

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  return (
    <dialog className="reports-dialog" ref={dialog} onClose={onClose}
      onCancel={(event) => { if (busy) event.preventDefault(); }} aria-labelledby="report-action-title">
      <h2 id="report-action-title">{deleting ? "Удалить отчёт?" : "Переименовать отчёт"}</h2>
      <form className="reports-setup-fields" onSubmit={(event) => { event.preventDefault(); onSubmit(title.trim()); }}>
        {deleting ? <p>Документ «{report.title}» будет удалён из истории вместе с файлом.</p> : (
          <label>Название отчёта
            <input value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={160} disabled={busy} />
          </label>
        )}
        {error && <p className="reports-field-error" role="alert">{error}</p>}
        <div className="reports-setup-actions">
          <button type="button" className="reports-button" disabled={busy} onClick={onClose}>Отмена</button>
          <button type="submit" className="reports-button reports-primary" disabled={busy || (!deleting && !title.trim())}>
            {deleting ? "Удалить" : "Сохранить"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function ReportHistory({ catalog, revision }) {
  const [filters, setFilters] = useState(initialFilters);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const [dialogError, setDialogError] = useState(null);
  const inFlight = useRef(false);
  const titles = Object.fromEntries(catalog.map(({ type, title }) => [type, title]));
  const formats = [...new Set(catalog.flatMap((item) => item.formats))].sort();
  const current = loaded?.filters === filters && loaded.attempt === attempt && loaded.revision === revision ? loaded : null;
  const data = current?.data;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const { search, type, format, sort, page } = filters;
      try {
        const data = await fetchReports({
          search: search.trim() || undefined, type: type || undefined, format: format || undefined,
          sort, page, limit: pageSize,
        }, controller.signal);
        if (!controller.signal.aborted) setLoaded({ filters, attempt, revision, data });
      } catch (error) {
        if (!controller.signal.aborted) setLoaded({ filters, attempt, revision, error: error.message });
      }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters, attempt, revision]);

  function changeFilters(values) {
    setFilters((previous) => ({ ...previous, page: 1, ...values }));
  }

  function refresh() {
    setAttempt((value) => value + 1);
  }

  async function run(action, report, title) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(action);
    setNotice(null);
    setDialogError(null);
    try {
      if (action === "download") {
        await downloadReport(report);
        return;
      }
      if (action === "rename") {
        await renameReport(report.id, title);
        setNotice({ message: "Название отчёта обновлено." });
      } else if (action === "delete") {
        await deleteReport(report.id);
        if (data?.items.length === 1 && filters.page > 1) changeFilters({ page: filters.page - 1 });
        setNotice({ message: "Отчёт удалён." });
      } else {
        const generated = await regenerateReport(report.id);
        setNotice(generated.status === "COMPLETED" ? { message: "Новый отчёт сформирован." } :
          { error: generated.error || "Не удалось сформировать отчёт." });
        changeFilters({});
      }
      setDialog(null);
      refresh();
    } catch (error) {
      if (action === "rename" || action === "delete") setDialogError(error.message);
      else setNotice({ error: error.message });
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  function onAction(action, report) {
    if (inFlight.current) return;
    if (action === "rename" || action === "delete" || action === "preview") {
      setDialogError(null);
      setDialog({ action, report });
    } else {
      run(action, report);
    }
  }

  const filtered = Boolean(filters.search.trim() || filters.type || filters.format);
  const pages = Math.ceil((data?.total ?? 0) / pageSize);
  return (
    <section className="reports-history" aria-labelledby="reports-history-title">
      <header className="reports-history-heading">
        <h2 id="reports-history-title">Мои отчёты</h2>
        {data && <span className="reports-count">Найдено: {data.total}</span>}
      </header>
      <div className="reports-filters">
        <label>
          <span>Поиск</span>
          <span className="reports-search">
            <ReportIcon name="search" />
            <input type="search" placeholder="По названию отчёта" value={filters.search} maxLength={160}
              onChange={(event) => changeFilters({ search: event.target.value })} />
          </span>
        </label>
        <label>Тип отчёта
          <select value={filters.type} onChange={(event) => changeFilters({ type: event.target.value })}>
            <option value="">Все типы</option>
            {catalog.map((item) => <option key={item.type} value={item.type}>{item.title}</option>)}
          </select>
        </label>
        <label>Формат
          <select value={filters.format} onChange={(event) => changeFilters({ format: event.target.value })}>
            <option value="">Все форматы</option>
            {formats.map((format) => <option key={format}>{format}</option>)}
          </select>
        </label>
        <label>Дата создания
          <select value={filters.sort} onChange={(event) => changeFilters({ sort: event.target.value })}>
            <option value="desc">Сначала новые</option>
            <option value="asc">Сначала старые</option>
          </select>
        </label>
      </div>
      {notice?.message && <p role="status">{notice.message}</p>}
      {notice?.error && <p className="reports-field-error" role="alert">{notice.error}</p>}
      {busy === "regenerate" && <p role="status">Формируем новый отчёт…</p>}
      {busy === "download" && <p role="status">Загружаем файл…</p>}
      {!current && <p role="status">Загружаем отчёты…</p>}
      {current?.error && (
        <div className="reports-empty">
          <p className="reports-field-error" role="alert">Не удалось загрузить отчёты. {current.error}</p>
          <button type="button" className="reports-button" onClick={refresh}>Повторить</button>
        </div>
      )}
      {data && !data.items.length && (
        <div className="reports-empty">
          <span className="reports-empty-icon"><ReportIcon name="folder" /></span>
          <p>{filtered ? "По заданным условиям отчёты не найдены." : "У вас пока нет отчётов."}</p>
          {filtered ? <button type="button" className="reports-button" onClick={() => setFilters(initialFilters)}>Сбросить фильтры</button>
            : <a className="reports-button reports-primary" href="#reports-create">Создать первый отчёт</a>}
        </div>
      )}
      {data?.items.length > 0 && (
        <table className="reports-table" role="table" aria-labelledby="reports-history-title">
          <thead role="rowgroup"><tr role="row">
            <th scope="col" role="columnheader">Документ</th>
            <th scope="col" role="columnheader">Тип</th>
            <th scope="col" role="columnheader">Период</th>
            <th scope="col" role="columnheader">Формат</th>
            <th scope="col" role="columnheader">Размер</th>
            <th scope="col" role="columnheader" aria-sort={filters.sort === "desc" ? "descending" : "ascending"}>Создан</th>
            <th scope="col" role="columnheader">Статус</th>
            <th scope="col" role="columnheader"><span className="reports-sr-only">Действия</span></th>
          </tr></thead>
          <tbody role="rowgroup">
            {data.items.map((report) => (
              <ReportRow key={report.id} report={report} typeTitle={titles[report.type]} busy={Boolean(busy)} onAction={onAction} />
            ))}
          </tbody>
        </table>
      )}
      {data && (pages > 1 || filters.page > 1) && (
        <nav className="reports-pagination" aria-label="Страницы отчётов">
          <button type="button" className="reports-button" disabled={filters.page === 1}
            onClick={() => changeFilters({ page: filters.page - 1 })}>Назад</button>
          <span>Страница {filters.page}{pages >= filters.page ? ` из ${pages}` : ""}</span>
          <button type="button" className="reports-button" disabled={filters.page >= pages}
            onClick={() => changeFilters({ page: filters.page + 1 })}>Далее</button>
        </nav>
      )}
      {dialog?.action === "preview" && <ReportPreviewDialog report={dialog.report} onClose={() => setDialog(null)} />}
      {dialog && dialog.action !== "preview" && <ReportActionDialog {...dialog} busy={Boolean(busy)} error={dialogError}
        onSubmit={(title) => run(dialog.action, dialog.report, title)} onClose={() => setDialog(null)} />}
    </section>
  );
}
