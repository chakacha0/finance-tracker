import { useState } from "react";
import { Link } from "react-router-dom";
import { currencySymbol } from "../../lib/currency";
import "../../style/TransactionForm.css";

const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = (accountId = "") => ({
  accountId,
  amount: "",
  type: "expense",
  categoryId: "",
  description: "",
  date: today(),
});

// categories — плоский список из GET /categories
export default function TransactionForm({
  editing,
  categories = [],
  accounts = [],
  onSubmit,
  onCancel,
}) {
  const [form, setForm] = useState(() => editing ? {
    accountId: editing.accountId ? String(editing.accountId) : "",
    amount: String(editing.amount),
    type: editing.type,
    categoryId: editing.categoryId ? String(editing.categoryId) : "",
    description: editing.description,
    date: editing.date,
  } : emptyForm());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const accountId = form.accountId || (accounts[0] ? String(accounts[0].id) : "");
  const account = accounts.find((a) => String(a.id) === accountId);

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  // категории выбранного типа: основные + их подкатегории
  const ofType = categories.filter((c) => c.type === form.type && c.manualAllowed !== false);
  const parents = ofType.filter((c) => !c.parentId);
  const chosen = ofType.find((c) => String(c.id) === form.categoryId);
  const categoryUnavailable = Boolean(form.categoryId && !chosen);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const amount = Number(String(form.amount).replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return setError("Введите сумму больше нуля");
    if (categoryUnavailable) return setError("Выберите доступную категорию.");
    setError("");
    setBusy(true);
    try {
      await onSubmit({
        accountId: account ? account.id : null,
        currency: account ? account.currency : undefined,
        type: form.type,
        description: form.description,
        date: form.date,
        amount,
        categoryId: chosen ? chosen.id : null,
        category: chosen ? chosen.name : "Без категории",
      });
      setForm(emptyForm(accountId));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="tx-form" onSubmit={handleSubmit}>
      <h2>{editing ? "Редактирование" : "Новая операция"}</h2>

      <div className="tx-switch">
        {[
          ["expense", "Расход"],
          ["income", "Доход"],
        ].map(([value, label]) => (
          <button
            type="button"
            disabled={busy}
            key={value}
            className={form.type === value ? `on ${value}` : ""}
            // при смене типа сбрасываем категорию: у доходов и расходов они разные
            onClick={() => setForm({ ...form, type: value, categoryId: "" })}
          >
            {label}
          </button>
        ))}
      </div>

      <label>
        Счёт
        <select name="accountId" value={accountId} onChange={onChange} disabled={busy}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
      </label>
      <label>
        Сумма{account ? `, ${currencySymbol(account.currency)}` : ""}
        <input
          type="number"
          name="amount"
          min="0.01"
          step="0.01"
          placeholder="0.00"
          value={form.amount}
          onChange={onChange}
          disabled={busy}
        />
      </label>
      <label>
        Категория
        <select name="categoryId" value={form.categoryId} onChange={onChange} disabled={busy}>
          <option value="">Без категории</option>
          {categoryUnavailable && <option value={form.categoryId} disabled>Выберите другую категорию</option>}
          {parents.map((p) => {
            const subs = ofType.filter((c) => c.parentId === p.id);
            return subs.length === 0 ? (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ) : (
              <optgroup key={p.id} label={p.name}>
                <option value={p.id}>{p.name} (общая)</option>
                {subs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
        {parents.length === 0 && (
          <small className="tx-hint">
            Категорий пока нет. <Link to="/categories">Создать</Link>
          </small>
        )}
      </label>
      <label>
        Описание
        <input
          name="description"
          placeholder="На что потрачено"
          value={form.description}
          onChange={onChange}
          disabled={busy}
        />
      </label>
      <label>
        Дата
        <input name="date" type="date" value={form.date} onChange={onChange} disabled={busy} />
      </label>

      {error && <p className="tx-error" role="alert">{error}</p>}

      <button type="submit" className="tx-btn" disabled={busy}>
        {busy ? "Сохраняю…" : editing ? "Сохранить" : "Добавить"}
      </button>
      {editing && (
        <button type="button" className="tx-btn ghost" onClick={onCancel} disabled={busy}>
          Отмена
        </button>
      )}
    </form>
  );
}
