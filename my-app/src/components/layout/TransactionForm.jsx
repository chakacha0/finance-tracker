import { useEffect, useState } from "react";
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
  const [form, setForm] = useState(emptyForm());
  const [error, setError] = useState("");

  // счёт по умолчанию — первый в списке
  const defaultAccountId = accounts[0] ? String(accounts[0].id) : "";

  useEffect(() => {
    setForm(
      editing
        ? {
            accountId: editing.accountId ? String(editing.accountId) : defaultAccountId,
            amount: String(editing.amount),
            type: editing.type,
            categoryId: editing.categoryId ? String(editing.categoryId) : "",
            description: editing.description,
            date: editing.date,
          }
        : emptyForm(defaultAccountId),
    );
    setError("");
  }, [editing, defaultAccountId]);

  const account = accounts.find((a) => String(a.id) === form.accountId);

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  // категории выбранного типа: основные + их подкатегории
  const ofType = categories.filter((c) => c.type === form.type);
  const parents = ofType.filter((c) => !c.parentId);

  const handleSubmit = (e) => {
    e.preventDefault();
    const amount = Number(String(form.amount).replace(",", "."));
    if (!amount || amount <= 0) return setError("Введите сумму больше нуля");

    const chosen = categories.find((c) => String(c.id) === form.categoryId);
    onSubmit({
      accountId: account ? account.id : null,
      currency: account ? account.currency : undefined,
      type: form.type,
      description: form.description,
      date: form.date,
      amount,
      categoryId: chosen ? chosen.id : null,
      category: chosen ? chosen.name : "Без категории",
    });
    setForm(emptyForm(form.accountId)); // счёт запоминаем для следующей операции
    setError("");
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
        <select name="accountId" value={form.accountId} onChange={onChange}>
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
          placeholder="0.00"
          value={form.amount}
          onChange={onChange}
        />
      </label>
      <label>
        Категория
        <select name="categoryId" value={form.categoryId} onChange={onChange}>
          <option value="">Без категории</option>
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
        />
      </label>
      <label>
        Дата
        <input name="date" type="date" value={form.date} onChange={onChange} />
      </label>

      {error && <p className="tx-error">{error}</p>}

      <button type="submit" className="tx-btn">
        {editing ? "Сохранить" : "Добавить"}
      </button>
      {editing && (
        <button type="button" className="tx-btn ghost" onClick={onCancel}>
          Отмена
        </button>
      )}
    </form>
  );
}