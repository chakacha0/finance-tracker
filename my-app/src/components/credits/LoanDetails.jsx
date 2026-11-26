import { useCallback, useEffect, useState } from "react";
import { deleteLoan, extraPayLoan, fetchAccounts, fetchLoan, payLoan, simulateLoan } from "../../api";
import { currencySymbol, formatMoney } from "../../lib/currency";
import { TYPE_LABEL, fmtDate, reminderInfo, useDebounced } from "./creditUtils";

// Результат сценария «а что если» в виде сравнения
function SimResult({ sim, currency }) {
  const fmt = (n) => formatMoney(n, currency);
  if (!sim) return null;
  return (
    <div className="cr-sim">
      <div>
        <span>Закроете кредит</span>
        <b>{fmtDate(sim.scenario.endDate)}</b>
      </div>
      <div>
        <span>Срок</span>
        <b>
          {sim.scenario.months} мес.
          {sim.savedMonths > 0 && <em> (на {sim.savedMonths} короче)</em>}
        </b>
      </div>
      <div>
        <span>Экономия на процентах</span>
        <b className="good">{fmt(sim.savedInterest)}</b>
      </div>
      <div>
        <span>Платёж в месяц</span>
        <b>{fmt(sim.nextPayment)}</b>
      </div>
    </div>
  );
}

// Досрочное погашение с предварительным расчётом
function ExtraForm({ loan, accountId, onDone }) {
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState("shorten");
  const [sim, setSim] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const debounced = useDebounced({ amount, mode });

  useEffect(() => {
    const value = Number(debounced.amount);
    if (!(value > 0) || value > loan.balance) {
      setSim(null);
      return;
    }
    const controller = new AbortController();
    simulateLoan(loan.id, { oneTime: value, mode: debounced.mode }, controller.signal)
      .then(setSim)
      .catch(() => {});
    return () => controller.abort();
  }, [debounced, loan.id, loan.balance]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await extraPayLoan(loan.id, amount, mode, accountId || undefined);
      setAmount("");
      await onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="cr-box" onSubmit={submit}>
      <h3>Досрочное погашение</h3>
      <div className="cr-inline">
        <input
          type="number"
          min="0"
          step="0.01"
          placeholder={`Сумма, ${currencySymbol(loan.currency)}`}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <button type="submit" className="cr-btn lime" disabled={busy || !accountId || !(Number(amount) > 0)}>
          Внести
        </button>
      </div>
      <div className="cr-switch small">
        <button type="button" className={mode === "shorten" ? "on" : ""} onClick={() => setMode("shorten")}>
          Сократить срок
        </button>
        <button type="button" className={mode === "reduce" ? "on" : ""} onClick={() => setMode("reduce")}>
          Уменьшить платёж
        </button>
      </div>
      <SimResult sim={sim} currency={loan.currency} />
      {error && <p className="cr-error">{error}</p>}
    </form>
  );
}

// Ползунок «а что если платить больше каждый месяц»
function WhatIf({ loan }) {
  const fmt = (n) => formatMoney(n, loan.currency);
  const max = Math.max(50, Math.ceil(loan.nextPayment));
  const [extra, setExtra] = useState(0);
  const [sim, setSim] = useState(null);
  const debounced = useDebounced(extra, 200);

  useEffect(() => {
    if (!debounced) {
      setSim(null);
      return;
    }
    const controller = new AbortController();
    simulateLoan(loan.id, { extraMonthly: debounced }, controller.signal)
      .then(setSim)
      .catch(() => {});
    return () => controller.abort();
  }, [debounced, loan.id]);

  return (
    <div className="cr-box">
      <h3>А что если платить больше?</h3>
      <p className="cr-muted">
        Доплата каждый месяц: <b>{fmt(extra)}</b>
      </p>
      <input
        className="cr-range"
        type="range"
        min="0"
        max={max}
        step="10"
        value={extra}
        onChange={(e) => setExtra(Number(e.target.value))}
      />
      {sim ? <SimResult sim={sim} currency={loan.currency} /> : <p className="cr-muted">Подвиньте ползунок, чтобы увидеть результат.</p>}
    </div>
  );
}

export default function LoanDetails({ id, onBack, onChanged }) {
  const [data, setData] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState("");
  const fmt = (n) => formatMoney(n, data?.loan.currency);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await fetchLoan(id));
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const loadAccounts = useCallback(() => {
    fetchAccounts().then(setAccounts).catch(() => {});
  }, []);
  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const refresh = async () => {
    await load();
    loadAccounts(); // остатки на счетах изменились
    onChanged();
  };

  const pay = async () => {
    setBusy(true);
    setError("");
    try {
      await payLoan(id, payAccountId || undefined);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    try {
      await deleteLoan(id);
      onChanged();
      onBack();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!data) {
    return (
      <div className="cr-details">
        <button className="cr-btn ghost" onClick={onBack}>← К списку</button>
        <p className="cr-muted">{error || "Загрузка…"}</p>
      </div>
    );
  }

  const { loan, schedule, payments } = data;
  // платить можно только со счёта в валюте кредита
  const loanAccounts = accounts.filter((a) => a.currency === loan.currency);
  const payAccountId =
    loanAccounts.find((a) => String(a.id) === accountId)?.id ?? loanAccounts[0]?.id ?? "";
  const info = reminderInfo(loan);
  const active = loan.status === "active";
  const rows = showAll ? schedule : schedule.slice(0, 12);

  return (
    <div className="cr-details">
      <div className="cr-details-head">
        <button className="cr-btn ghost" onClick={onBack}>← К списку</button>
        {!confirmDelete ? (
          <button className="cr-btn danger" onClick={() => setConfirmDelete(true)}>Удалить</button>
        ) : (
          <span className="cr-inline">
            <button className="cr-btn danger" onClick={remove}>Да, удалить</button>
            <button className="cr-btn ghost" onClick={() => setConfirmDelete(false)}>Отмена</button>
          </span>
        )}
      </div>

      <h2 className="cr-name">{loan.name}</h2>
      <p className="cr-muted">
        {TYPE_LABEL[loan.paymentType]} · {loan.annualRate}% годовых · на {loan.termMonths} мес.
      </p>
      <span className={`cr-badge ${info.cls}`}>{info.text}</span>

      {error && <p className="cr-error">{error}</p>}

      <div className="cr-stats">
        <div><span>Остаток долга</span><b>{fmt(loan.balance)}</b></div>
        <div><span>Следующий платёж</span><b>{active ? fmt(loan.nextPayment) : "—"}</b></div>
        <div><span>Дата платежа</span><b>{fmtDate(loan.nextDueDate)}</b></div>
        <div><span>Осталось месяцев</span><b>{loan.remainingMonths}</b></div>
        <div><span>Закрытие кредита</span><b>{fmtDate(loan.endDate)}</b></div>
        <div><span>Ещё процентов</span><b>{fmt(loan.interestLeft)}</b></div>
      </div>

      <div className="cr-progress">
        <i style={{ width: `${loan.paidPercent}%` }} />
      </div>
      <p className="cr-muted">Погашено {loan.paidPercent}% от {fmt(loan.principal)}</p>

      {active && (
        <>
          <label className="cr-account">
            Списать со счёта
            <select value={payAccountId} onChange={(e) => setAccountId(e.target.value)}>
              {loanAccounts.length === 0 && <option value="">Нет счёта в {loan.currency}</option>}
              {loanAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatMoney(a.balance, a.currency)})
                </option>
              ))}
            </select>
          </label>
          <button className="cr-btn lime big" onClick={pay} disabled={busy || !payAccountId}>
            {busy ? "Вношу…" : `Внести платёж ${fmt(loan.nextPayment)}`}
          </button>
          <div className="cr-two">
            <ExtraForm loan={loan} accountId={payAccountId} onDone={refresh} />
            <WhatIf loan={loan} />
          </div>
        </>
      )}

      {schedule.length > 0 && (
        <section className="cr-box">
          <h3>График платежей</h3>
          <div className="cr-table-wrap">
            <table className="cr-table">
              <thead>
                <tr><th>№</th><th>Дата</th><th>Платёж</th><th>Проценты</th><th>Долг</th><th>Остаток</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.n}>
                    <td>{r.n}</td>
                    <td>{new Date(r.date).toLocaleDateString("ru-RU")}</td>
                    <td>{fmt(r.payment)}</td>
                    <td>{fmt(r.interest)}</td>
                    <td>{fmt(r.principal)}</td>
                    <td>{fmt(r.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {schedule.length > 12 && (
            <button className="cr-btn ghost" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Свернуть" : `Показать все ${schedule.length}`}
            </button>
          )}
        </section>
      )}

      <section className="cr-box">
        <h3>История платежей</h3>
        {payments.length === 0 ? (
          <p className="cr-muted">Платежей пока нет.</p>
        ) : (
          <ul className="cr-history">
            {payments.map((p) => (
              <li key={p.id}>
                <span>{new Date(p.date).toLocaleDateString("ru-RU")}</span>
                <span>
                  {p.kind === "extra"
                    ? `Досрочно (${p.extraMode === "reduce" ? "уменьшен платёж" : "сокращён срок"})`
                    : "Платёж по графику"}
                </span>
                <b>{fmt(p.amount)}</b>
                <small>остаток {fmt(p.balanceAfter)}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}