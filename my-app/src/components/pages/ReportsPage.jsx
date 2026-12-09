import { useState } from "react";
import ReportHistory from "../reports/ReportHistory";
import ReportIcon from "../reports/ReportIcon";
import ReportSetupDialog from "../reports/ReportSetupDialog";
import "../../style/Reports.css";

const catalog = [
  {
    id: "overview",
    type: "FINANCIAL_SUMMARY",
    title: "Общий финансовый отчёт",
    description: "Получите полную картину своего финансового положения за выбранный период",
    formats: ["PDF", "XLSX"],
  },
  {
    id: "operations",
    type: "TRANSACTIONS",
    title: "Финансовые операции",
    description: "Сформируйте подробную выписку по своим доходам, расходам и переводам",
    formats: ["PDF", "XLSX", "CSV"],
  },
  {
    id: "budget",
    type: "BUDGET_EXECUTION",
    title: "Исполнение бюджета",
    description: "Узнайте, насколько успешно вы придерживались своего финансового плана",
    formats: ["PDF", "XLSX"],
  },
  {
    id: "deposits",
    type: "DEPOSITS",
    title: "Банковские вклады",
    description: "Оцените доходность своих вкладов и полученную прибыль",
    formats: ["PDF", "XLSX"],
  },
];

function ReportCard({ item, onCreate }) {
  const { id, title, formats, description } = item;
  return (
    <article className="reports-card" data-type={id}>
      <span className="reports-card-icon"><ReportIcon name={id} /></span>
      <h3>{title}</h3>
      <p>{description}.</p>
      <div className="reports-card-footer">
        <ul className="reports-formats" aria-label="Доступные форматы">
          {formats.map((format) => <li key={format}>{format}</li>)}
        </ul>
        <button type="button" className="reports-button reports-primary" aria-label={`Создать отчёт: ${title}`} onClick={onCreate}>
          <ReportIcon name="plus" /> Создать отчёт
        </button>
      </div>
    </article>
  );
}

export default function ReportsPage() {
  const [item, setItem] = useState(null);
  const [revision, setRevision] = useState(0);

  return (
    <div className="reports-page">
      <header className="reports-hero">
        <div>
          <h1>Отчётность</h1>
          <p>Ваши финансы в удобных документах</p>
        </div>
        <div className="reports-illustration" aria-hidden="true">
          <span><ReportIcon name="overview" /></span>
        </div>
      </header>
      <section aria-labelledby="reports-create">
        <h2 className="reports-create-title" id="reports-create" tabIndex={-1}>Создать отчёт</h2>
        <div className="reports-grid">
          {catalog.map((item) => (
            <ReportCard key={item.id} item={item} onCreate={() => setItem(item)} />
          ))}
        </div>
      </section>
      <ReportHistory catalog={catalog} revision={revision} />
      {item && <ReportSetupDialog item={item} onClose={() => setItem(null)} onReportCreated={() => setRevision((value) => value + 1)} />}
    </div>
  );
}
