import { useEffect, useRef } from "react";
import { CURRENCIES } from "../../lib/currency";
import ReportIcon from "./ReportIcon";
import ReportSetupFilters from "./ReportSetupFilters";
import { contentLabels, describePeriod, periods, requiredContent, visibleContent } from "./reportSetup";
import useReportSetup from "./useReportSetup";

const formatDescriptions = {
  PDF: "Оформленный документ для чтения и печати",
  XLSX: "Редактируемая таблица для самостоятельного анализа",
  CSV: "Экспорт табличных данных",
};

function PeriodFields({ draft, period, update, error }) {
  return (
    <div className="reports-setup-fields">
      <label>Отчётный период
        <select value={draft.preset} onChange={(event) => update({ preset: event.target.value })}
          aria-describedby="reports-period-bounds">
          {periods.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {draft.preset === "custom" && (
        <div className="reports-setup-columns">
          <label>Начало периода
            <input type="date" value={draft.from} onChange={(event) => update({ from: event.target.value })}
              aria-invalid={Boolean(error)} aria-describedby="reports-period-bounds" required />
          </label>
          <label>Конец периода
            <input type="date" value={draft.to} onChange={(event) => update({ to: event.target.value })}
              aria-invalid={Boolean(error)} aria-describedby="reports-period-bounds" required />
          </label>
        </div>
      )}
      <p className={error ? "reports-field-error" : "reports-field-note"} id="reports-period-bounds" aria-live="polite">
        {error || describePeriod(period)}
      </p>
    </div>
  );
}

export default function ReportSetupDialog({ item, onClose, onReportCreated }) {
  const dialog = useRef(null);
  const { draft, update, period, title, errors, ready, result, run, download, pending, source, retry, baseCurrency } = useReportSetup(item, onReportCreated);

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  return (
    <dialog className="reports-dialog reports-setup-dialog" ref={dialog} onClose={onClose}
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      aria-labelledby="report-setup-title" aria-describedby="report-setup-description">
      <form className="reports-setup-form" noValidate onSubmit={(event) => { event.preventDefault(); run(); }}>
        <header className="reports-setup-header" data-type={item.id}>
          <span className="reports-card-icon"><ReportIcon name={item.id} /></span>
          <div>
            <h2 id="report-setup-title">{item.title}</h2>
            <p id="report-setup-description">{item.description}.</p>
          </div>
        </header>
        <fieldset className="reports-setup-body" disabled={Boolean(pending)} aria-label="Параметры отчёта">
          <div className="reports-setup-fields">
            <label>Название отчёта
              <input value={title} onChange={(event) => update({ customTitle: event.target.value })} required
                aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? "reports-title-error" : undefined} />
            </label>
            {errors.title && <p className="reports-field-error" id="reports-title-error">{errors.title}</p>}
            <div className="reports-setup-columns">
              <PeriodFields draft={draft} period={period} update={update} error={errors.period} />
              <div className="reports-setup-fields">
                <label>Валюта отчёта
                  <select value={draft.currency} onChange={(event) => update({ currency: event.target.value })} aria-describedby="reports-currency-note">
                    {CURRENCIES.map(({ code, name }) => <option key={code} value={code}>{code} — {name}</option>)}
                  </select>
                </label>
                <p className="reports-field-note" id="reports-currency-note">Итоговые суммы будут показаны в этой валюте.</p>
              </div>
            </div>
          </div>

          <fieldset className="reports-setup-section">
            <legend>Фильтры</legend>
            <div className="reports-setup-fields">
              {!source && <p className="reports-field-note" role="status">Загружаем данные для фильтров…</p>}
              {source?.error && (
                <div className="reports-setup-fields">
                  <p className="reports-field-error" role="alert">Не удалось загрузить данные для фильтров. {source.error}</p>
                  <button type="button" className="reports-button reports-retry" onClick={retry}>Повторить</button>
                </div>
              )}
              {source?.data && <ReportSetupFilters type={item.id} draft={draft} data={source.data} update={update} errors={errors} baseCurrency={baseCurrency} />}
            </div>
          </fieldset>

          <fieldset className="reports-setup-section">
            <legend>Содержание отчёта</legend>
            <p className="reports-field-note">{requiredContent[item.id]}</p>
            <div className="reports-setup-columns reports-content-options">
              {visibleContent(item.id, draft.format, draft.preset).map((key) => (
                <label className="reports-check" key={key}>
                  <input type="checkbox" checked={draft.content[key]}
                    onChange={(event) => update({ content: { ...draft.content, [key]: event.target.checked } })} />
                  {contentLabels[key]}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="reports-setup-section">
            <legend>Формат файла</legend>
            {errors.format && <p className="reports-field-error" role="alert">{errors.format}</p>}
            <div className="reports-format-options">
              {item.formats.map((format) => (
                <label key={format} className="reports-format-option">
                  <input type="radio" name="report-format" value={format} checked={draft.format === format}
                    onChange={() => update({ format })} />
                  <strong>{format}</strong>
                  <small>{formatDescriptions[format]}</small>
                </label>
              ))}
            </div>
          </fieldset>
        </fieldset>
        <footer className="reports-setup-footer">
          <p role="status" className="reports-field-note">
            {pending === "generate" && "Формируем отчёт…"}
            {pending === "download" && "Загружаем файл…"}
            {!pending && result?.report && "Отчёт сформирован."}
          </p>
          {result?.error && <p role="alert" className="reports-field-error">{result.error}</p>}
          <div className="reports-setup-actions">
            <button type="button" className="reports-button" disabled={Boolean(pending)} onClick={() => dialog.current.close()}>
              {result?.report ? "Закрыть" : "Отмена"}
            </button>
            {result?.report && <button type="button" className="reports-button" disabled={Boolean(pending)} onClick={download}>Скачать файл</button>}
            <button type="submit" className="reports-button reports-primary" disabled={!ready || Boolean(pending)}>Сформировать отчёт</button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
