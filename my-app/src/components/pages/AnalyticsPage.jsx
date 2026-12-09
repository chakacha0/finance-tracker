import { useEffect, useState } from "react";
import { Navigate, NavLink, useParams } from "react-router-dom";
import { fetchCategories } from "../../api/categories";
import { fetchDeposits } from "../../api/deposits";
import { fetchLoans } from "../../api/loans";
import { fetchPiggyBanks } from "../../api/piggyBanks";
import { fetchTransactions } from "../../api/transactions";
import { useCurrency } from "../../lib/currency";
import { BudgetReport, FlowReport } from "../analytics/FlowReport";
import { CreditsReport, DepositsReport, SavingsReport } from "../analytics/PortfolioReports";
import "../../style/Analytics.css";

async function fetchFinancialData(signal) {
  const [operations, categories] = await Promise.all([fetchTransactions({ signal }), fetchCategories(signal)]);
  return { operations, categories, today: new Date() };
}

const sections = [
  { id: "expenses", name: "Расходы", load: fetchFinancialData, Report: FlowReport, type: "expense" },
  { id: "income", name: "Доходы", load: fetchFinancialData, Report: FlowReport, type: "income" },
  { id: "budgets", name: "Бюджеты", load: fetchFinancialData, Report: BudgetReport },
  { id: "savings", name: "Накопления", load: fetchPiggyBanks, Report: SavingsReport },
  { id: "deposits", name: "Вклады", load: fetchDeposits, Report: DepositsReport },
  { id: "credits", name: "Кредиты", load: fetchLoans, Report: CreditsReport },
];

function AnalyticsContent({ section }) {
  const { id, load, Report, type } = section;
  const currency = useCurrency();
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ load, data });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ load, error: error.message });
    });
    return () => controller.abort();
  }, [load, revision]);

  if (result?.load !== load) return <p className="analytics-note" role="status">Загружаем данные…</p>;
  if (result.error) {
    return (
      <div className="analytics-panel">
        <p role="alert">{result.error}</p>
        <button type="button" className="analytics-retry" onClick={() => {
          setResult(null);
          setRevision((value) => value + 1);
        }}>Повторить</button>
      </div>
    );
  }
  return <Report key={id} data={result.data} currency={currency} type={type} />;
}

export default function AnalyticsPage() {
  const { section } = useParams();
  const active = sections.find(({ id }) => id === section);

  if (!active) return <Navigate to="/analytics/expenses" replace />;
  return (
    <div className="analytics">
      <h1>Аналитика</h1>
      <nav className="analytics-nav" aria-label="Разделы аналитики">
        {sections.map(({ id, name }) => <NavLink key={id} to={`/analytics/${id}`}>{name}</NavLink>)}
      </nav>
      <AnalyticsContent section={active} />
    </div>
  );
}
