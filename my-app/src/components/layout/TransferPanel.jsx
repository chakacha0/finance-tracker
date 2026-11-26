import { useCallback, useEffect, useState } from "react";
import { convertAmount, createTransfer, deleteTransfer, fetchTransfers } from "../../api";
import { formatMoney } from "../../lib/currency";
import { useDebounced } from "../credits/creditUtils";

const today = () => new Date().toISOString().slice(0, 10);

// Переводы между своими счетами + история
export default function TransferPanel({ accounts, onChanged }) {
  const [transfers, setTransfers] = useState([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    fromAccountId: "",
    toAccountId: "",
    fromAmount: "",
    toAmount: "",
    date: today(),
    description: "",
  });
  const [toTouched, setToTouched] = useState(false); // сумму зачисления правили вручную

  const byId = Object.fromEntries(accounts.map((a) => [a.id, a]));
  const from = byId[form.fromAccountId];
  const to = byId[form.toAccountId];
  const crossCurrency = from && to && from.currency !== to.currency;

  const load = useCallback(async () => {
    try {
      setTransfers(await fetchTransfers());
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  // для разных валют подсказываем сумму зачисления по курсу, её можно поправить
  const debounced = useDebounced({
    amount: form.fromAmount,
    from: from?.currency,
    to: to?.currency,
    date: form.date,
  });
  useEffect(() => {
    if (!crossCurrency || toTouched || !(Number(debounced.amount) > 0)) return;
    const controller = new AbortController();
    convertAmount(debounced, controller.signal)
      .then((result) => setForm((f) => ({ ...f, toAmount: String(result) })))
      .catch(() => {});
    return () => controller.abort();
  }, [debounced, crossCurrency, toTouched]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await createTransfer(form);
      setForm({ ...form, fromAmount: "", toAmount: "", description: "" });
      setToTouched(false);
      setOpen(false);
      await load();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    try {
      await deleteTransfer(id);
      await load();
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  if (accounts.length < 2) {
    return (
      <section className="acc-transfers">
        <h2>Переводы</h2>
        <p className="acc-muted">Для перевода нужно хотя бы два счёта.</p>
      </section>
    );
  }

  return (
    <section className="acc-transfers">
      <div className="acc-group-head">
        <h2>Переводы</h2>
        {!open && (
          <button className="acc-btn violet" onClick={() => setOpen(true)}>
            Новый перевод
          </button>
        )}
      </div>

      {error && <p className="acc-error">{error}</p>}

      {open && (
        <form className="acc-form" onSubmit={submit}>
          <h2>Перевод между счетами</h2>
          <div className="acc-row">
            <label>
              Откуда
              <select name="fromAccountId" value={form.fromAccountId} onChange={set} required>
                <option value="">Выберите счёт</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatMoney(a.balance, a.currency)})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Куда
              <select name="toAccountId" value={form.toAccountId} onChange={set} required>
                <option value="">Выберите счёт</option>
                {accounts
                  .filter((a) => String(a.id) !== form.fromAccountId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div className="acc-row">
            <label>
              Сумма{from ? `, ${from.currency}` : ""}
              <input name="fromAmount" type="number" min="0" step="0.01" value={form.fromAmount} onChange={set} />
            </label>
            {crossCurrency && (
              <label>
                Придёт, {to.currency}
                <input
                  name="toAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.toAmount}
                  onChange={(e) => {
                    setToTouched(true);
                    set(e);
                  }}
                />
              </label>
            )}
          </div>
          {crossCurrency && (
            <p className="acc-hint">
              Сумма зачисления подставлена по курсу Нацбанка. Если банк провёл по другому курсу, поправьте её.
            </p>
          )}
          <div className="acc-row">
            <label>
              Дата
              <input name="date" type="date" value={form.date} onChange={set} />
            </label>
            <label>
              Комментарий
              <input name="description" value={form.description} onChange={set} maxLength={255} placeholder="Необязательно" />
            </label>
          </div>
          <div className="acc-row">
            <button type="submit" className="acc-btn lime" disabled={busy}>
              {busy ? "Перевожу…" : "Перевести"}
            </button>
            <button type="button" className="acc-btn ghost" onClick={() => setOpen(false)}>
              Отмена
            </button>
          </div>
        </form>
      )}

      {transfers.length === 0 ? (
        <p className="acc-muted">Переводов пока нет.</p>
      ) : (
        <ul className="acc-history">
          {transfers.map((t) => {
            const a = byId[t.fromAccountId];
            const b = byId[t.toAccountId];
            return (
              <li key={t.id}>
                <span className="acc-history-date">{new Date(t.date).toLocaleDateString("ru-RU")}</span>
                <span className="acc-history-main">
                  {a?.name ?? "?"} → {b?.name ?? "?"}
                  {t.description && <small>{t.description}</small>}
                </span>
                <b>
                  {a ? formatMoney(t.fromAmount, a.currency) : t.fromAmount}
                  {a && b && a.currency !== b.currency && ` → ${formatMoney(t.toAmount, b.currency)}`}
                </b>
                <button className="acc-history-del" onClick={() => remove(t.id)} title="Удалить перевод">
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}