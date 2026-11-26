import { useCallback, useEffect, useState } from "react";
import { fetchLoans } from "../../api";
import LoanForm from "../credits/LoanForm";
import LoanDetails from "../credits/LoanDetails";
import { formatMoney } from "../../lib/currency";
import { TYPE_LABEL, fmtDate, reminderInfo } from "../credits/creditUtils";
import "../../style/Credits.css";

export default function CreditsPage() {
  const fmt = (n, cur) => formatMoney(n, cur);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await fetchLoans());
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (selectedId) {
    return (
      <div className="cr">
        <LoanDetails id={selectedId} onBack={() => setSelectedId(null)} onChanged={load} />
      </div>
    );
  }

  const loans = data?.loans ?? [];
  const summary = data?.summary;
  const attention = loans.filter((l) => ["overdue", "due", "soon"].includes(l.reminder.state));

  return (
    <div className="cr">
      <div className="cr-top">
        <h1 className="cr-title">Кредиты</h1>
        {!creating && (
          <button className="cr-btn violet" onClick={() => setCreating(true)}>
            + Новый кредит
          </button>
        )}
      </div>

      {error && <p className="cr-error">{error}</p>}

      {creating && (
        <LoanForm
          onCancel={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            load();
          }}
        />
      )}

      {summary && summary.activeCount > 0 && (
        <section className="cr-summary">
          <div><span>Общий долг</span><b>{fmt(summary.totalDebt, summary.baseCurrency)}</b></div>
          <div><span>Платежей в месяц</span><b>{fmt(summary.monthlyTotal, summary.baseCurrency)}</b></div>
          <div><span>К оплате в этом месяце</span><b>{fmt(summary.dueThisMonth, summary.baseCurrency)}</b></div>
          <div className={summary.overdueCount ? "bad" : ""}>
            <span>Просрочено</span>
            <b>{summary.overdueCount}</b>
          </div>
          {summary.nearest && (
            <div className="wide">
              <span>Ближайший платёж</span>
              <b>
                {summary.nearest.name}: {fmt(summary.nearest.amount, summary.nearest.currency)}, {fmtDate(summary.nearest.date)}
              </b>
            </div>
          )}
        </section>
      )}

      {summary?.incomplete && (
        <p className="cr-error">Для части кредитов не удалось получить курс, они не вошли в общие суммы.</p>
      )}

      {attention.length > 0 && (
        <section className="cr-alerts">
          {attention.map((l) => {
            const info = reminderInfo(l);
            return (
              <button key={l.id} className={`cr-alert ${info.cls}`} onClick={() => setSelectedId(l.id)}>
                <b>{l.name}</b>
                <span>{info.text} · {fmt(l.nextPayment, l.currency)}</span>
              </button>
            );
          })}
        </section>
      )}

      {!data && !error && <p className="cr-muted">Загрузка…</p>}
      {data && loans.length === 0 && !creating && (
        <p className="cr-empty">Кредитов пока нет. Добавьте первый, чтобы видеть график платежей и переплату.</p>
      )}

      <div className="cr-grid">
        {loans.map((l) => {
          const info = reminderInfo(l);
          return (
            <article
              key={l.id}
              className={`cr-card ${l.status}`}
              onClick={() => setSelectedId(l.id)}
            >
              <h3>{l.name}</h3>
              <p className="cr-muted">
                {TYPE_LABEL[l.paymentType]} · {l.annualRate}%
              </p>
              <div className="cr-card-sum">{fmt(l.balance, l.currency)}</div>
              <div className="cr-progress">
                <i style={{ width: `${l.paidPercent}%` }} />
              </div>
              <p className="cr-muted">
                Погашено {l.paidPercent}%
                {l.status === "active" && <> · платёж {fmt(l.nextPayment, l.currency)}</>}
              </p>
              <span className={`cr-badge ${info.cls}`}>{info.text}</span>
            </article>
          );
        })}
      </div>
    </div>
  );
}