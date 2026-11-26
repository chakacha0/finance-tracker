import { useEffect, useState } from "react";
import { calcLoan, createLoan } from "../../api";
import { CURRENCIES, currencySymbol, useCurrency } from "../../lib/currency";
import { formatMoney } from "../../lib/currency";
import { fmtDate, useDebounced } from "./creditUtils";

const today = () => new Date().toISOString().slice(0, 10);
const empty = (currency = "BYN") => ({
  name: "",
  currency,
  principal: "",
  annualRate: "",
  termMonths: "",
  paymentType: "annuity",
  paymentDay: "10",
  graceDays: "0",
  startDate: today(),
});

// Форма нового кредита с живым расчётом платежа и переплаты
export default function LoanForm({ onCreated, onCancel }) {
  const baseCurrency = useCurrency();
  const [form, setForm] = useState(empty(baseCurrency));
  const [calc, setCalc] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const fmt = (n) => formatMoney(n, form.currency);
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const debounced = useDebounced(form);

  useEffect(() => {
    const f = debounced;
    if (!(Number(f.principal) > 0) || !(Number(f.termMonths) > 0) || f.annualRate === "") {
      setCalc(null);
      return;
    }
    const controller = new AbortController();
    calcLoan(f, controller.signal)
      .then((r) => {
        setCalc(r);
        setError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setCalc(null);
          setError(e.message);
        }
      });
    return () => controller.abort();
  }, [debounced]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await createLoan(form);
      onCreated();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="cr-form" onSubmit={submit}>
      <h2>Новый кредит</h2>

      <label>
        Название
        <input name="name" placeholder="Например, Телефон" value={form.name} onChange={set} maxLength={60} />
      </label>

      <div className="cr-row">
        <label>
          Валюта
          <select name="currency" value={form.currency} onChange={set}>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>{c.code}</option>
            ))}
          </select>
        </label>
        <label>
          Сумма, {currencySymbol(form.currency)}
          <input name="principal" type="number" min="0" step="0.01" value={form.principal} onChange={set} />
        </label>
        <label>
          Ставка, % годовых
          <input name="annualRate" type="number" min="0" max="100" step="0.01" value={form.annualRate} onChange={set} />
        </label>
      </div>

      <div className="cr-row">
        <label>
          Срок, месяцев
          <input name="termMonths" type="number" min="1" max="600" value={form.termMonths} onChange={set} />
        </label>
        <label>
          День платежа
          <input name="paymentDay" type="number" min="1" max="31" value={form.paymentDay} onChange={set} />
        </label>
      </div>

      <div className="cr-row">
        <label>
          Дата оформления
          <input name="startDate" type="date" value={form.startDate} onChange={set} />
        </label>
        <label>
          Льготных дней
          <input name="graceDays" type="number" min="0" max="30" value={form.graceDays} onChange={set} />
        </label>
      </div>

      <div className="cr-switch">
        {[
          ["annuity", "Аннуитетный"],
          ["diff", "Дифференцированный"],
        ].map(([v, l]) => (
          <button
            type="button"
            key={v}
            className={form.paymentType === v ? "on" : ""}
            onClick={() => setForm({ ...form, paymentType: v })}
          >
            {l}
          </button>
        ))}
      </div>

      {calc && (
        <div className="cr-calc">
          <div>
            <span>{form.paymentType === "annuity" ? "Платёж в месяц" : "Первый платёж"}</span>
            <b>{fmt(calc.firstPayment)}</b>
          </div>
          {form.paymentType === "diff" && (
            <div>
              <span>Последний платёж</span>
              <b>{fmt(calc.lastPayment)}</b>
            </div>
          )}
          <div>
            <span>Переплата</span>
            <b>{fmt(calc.overpayment)}</b>
          </div>
          <div>
            <span>Всего вернёте</span>
            <b>{fmt(calc.total)}</b>
          </div>
          <div>
            <span>Закрытие</span>
            <b>{fmtDate(calc.endDate)}</b>
          </div>
        </div>
      )}

      {error && <p className="cr-error">{error}</p>}

      <div className="cr-actions">
        <button type="submit" className="cr-btn lime" disabled={busy}>
          {busy ? "Сохраняю…" : "Добавить кредит"}
        </button>
        <button type="button" className="cr-btn ghost" onClick={onCancel}>
          Отмена
        </button>
      </div>
    </form>
  );
}