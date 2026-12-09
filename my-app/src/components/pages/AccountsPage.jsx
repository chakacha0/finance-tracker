

import { useCallback, useEffect, useState } from "react";
import {
  adjustAccount,
  createAccount,
  deleteAccount,
  fetchAccounts,
  fetchAccountsSummary,
  updateAccount,
} from "../../api";
import { formatMoney, useCurrency } from "../../lib/currency";
import CurrencySelect from "../layout/CurrencySelect";
import TransferPanel from "../layout/TransferPanel";
import "../../style/Accounts.css";

// порядок ключей = порядок групп на странице
export const ACCOUNT_TYPES = {
  cash: "Наличные",
  card: "Карты",
  credit: "Кредитные карты",
};

const accountTypeLabel = (type) => type === "credit" ? "Кредитная карта" : ACCOUNT_TYPES[type];

const emptyForm = (currency) => ({
  name: "",
  type: "card",
  currency,
  initialBalance: "",
});

export default function AccountsPage() {
  const baseCurrency = useCurrency();
  const [accounts, setAccounts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyForm(baseCurrency));
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, sum] = await Promise.all([fetchAccounts(), fetchAccountsSummary()]);
      setAccounts(list);
      setSummary(sum);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = (e) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await createAccount(form);
      setForm(emptyForm(baseCurrency));
      setCreating(false);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // операции над карточкой: при успехе перезагружаем список, при ошибке показываем её
  const run = async (action) => {
    setError("");
    try {
      await action();
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="acc">
      <div className="acc-top">
        <h1 className="acc-title">Счета</h1>
        {!creating && (
          <button className="acc-btn violet" onClick={() => setCreating(true)}>
            + Новый счёт
          </button>
        )}
      </div>

      {error && <p className="acc-error">{error}</p>}

      {summary && (
        <section className="acc-total">
          <span>Всего на счетах</span>
          <b>{formatMoney(summary.total, summary.baseCurrency)}</b>
          {summary.incomplete && (
            <small>Для части счетов не удалось получить курс, они не вошли в сумму.</small>
          )}
        </section>
      )}

      {creating && (
        <form className="acc-form" onSubmit={submit}>
          <h2>Новый счёт</h2>
          <label>
            Название
            <input name="name" placeholder="Например, Карта Альфа" value={form.name} onChange={set} maxLength={60} />
          </label>
          <div className="acc-row">
            <label>
              Тип
              <select name="type" value={form.type} onChange={set}>
                {Object.keys(ACCOUNT_TYPES).map((type) => (
                  <option key={type} value={type}>{accountTypeLabel(type)}</option>
                ))}
              </select>
              {form.type === "credit" && <span className="acc-type-hint">Можно уходить в минус</span>}
            </label>
            <div className="acc-currency-field">
              <span>Валюта</span>
              <CurrencySelect value={form.currency} disabled={busy}
                onChange={(currency) => setForm((current) => ({ ...current, currency }))} />
            </div>
          </div>
          <label>
            Стартовый остаток
            <input name="initialBalance" type="number" step="0.01" min={form.type === "credit" ? undefined : 0} placeholder="0.00" value={form.initialBalance} onChange={set} />
          </label>
          <div className="acc-row">
            <button type="submit" className="acc-btn lime" disabled={busy}>
              {busy ? "Сохраняю…" : "Добавить"}
            </button>
            <button type="button" className="acc-btn ghost" onClick={() => setCreating(false)}>
              Отмена
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="acc-muted">Загрузка…</p>
      ) : (
        <>
          {Object.keys(ACCOUNT_TYPES).map((type) => {
            const group = accounts.filter((a) => a.type === type);
            if (group.length === 0) return null;

            // сумма группы в основной валюте (счета без курса в неё не входят)
            const subtotal = group.reduce((sum, a) => {
              const b = summary?.accounts.find((x) => x.id === a.id)?.balanceBase;
              return sum + (b ?? 0);
            }, 0);

            return (
              <section className="acc-group" key={type}>
                <div className="acc-group-head">
                  <h2>{ACCOUNT_TYPES[type]}</h2>
                  {summary && (
                    <span>{formatMoney(subtotal, summary.baseCurrency)}</span>
                  )}
                </div>
                <div className="acc-grid">
                  {group.map((a) => (
                    <AccountCard
                      key={a.id}
                      account={a}
                      baseInfo={summary?.accounts.find((x) => x.id === a.id)}
                      baseCurrency={summary?.baseCurrency}
                      onSave={(payload) => run(() => updateAccount(a.id, payload))}
                      onAdjust={(balance) => run(() => adjustAccount(a.id, balance))}
                      onDelete={() => run(() => deleteAccount(a.id))}
                    />
                  ))}
                </div>
              </section>
            );
          })}

          <TransferPanel accounts={accounts} onChanged={load} />
        </>
      )}
    </div>
  );
}

function AccountCard({ account, baseInfo, baseCurrency, onSave, onAdjust, onDelete }) {
  const [mode, setMode] = useState("view"); // view | edit | adjust | delete
  const [name, setName] = useState(account.name);
  const [type, setType] = useState(account.type);
  const [initial, setInitial] = useState(account.initialBalance);
  const [target, setTarget] = useState("");

  const creditBlocked = account.type !== "credit" && account.balance < 0;
  const legacyInitial = account.type !== "credit" && Number(initial) === Number(account.initialBalance);
  const minInitial = type === "credit" || legacyInitial ? undefined : 0;
  const close = () => setMode("view");

  const edit = () => {
    setName(account.name);
    setType(account.type);
    setInitial(account.initialBalance);
    setMode("edit");
  };

  return (
    <article className={`acc-card ${account.type}`}>
      {mode === "edit" ? (
        <form
          className="acc-edit"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ name, type, initialBalance: initial });
            close();
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <label>
            Тип
            <select value={type} onChange={(e) => setType(e.target.value)}>
              {Object.keys(ACCOUNT_TYPES).map((option) => (
                <option key={option} value={option} disabled={option === "credit" && creditBlocked}>
                  {accountTypeLabel(option)}
                </option>
              ))}
            </select>
            {type === "credit" && <span className="acc-type-hint">Можно уходить в минус</span>}
            {creditBlocked && <span className="acc-type-hint">Кредитная карта доступна при балансе от нуля.</span>}
          </label>
          <label>
            Стартовый остаток
            <input type="number" step="0.01" min={minInitial} value={initial} onChange={(e) => setInitial(e.target.value)} />
          </label>
          <div className="acc-row">
            <button className="acc-btn lime" type="submit">Сохранить</button>
            <button className="acc-btn ghost" type="button" onClick={close}>Отмена</button>
          </div>
        </form>
      ) : (
        <>
          <div className="acc-kind">{accountTypeLabel(account.type)} · {account.currency}</div>
          <h3 className="acc-name">{account.name}</h3>
          {account.type === "credit" && <div className="acc-kind">Можно уходить в минус</div>}
          <div className={`acc-balance ${account.balance < 0 ? "neg" : ""}`}>
            {formatMoney(account.balance, account.currency)}
          </div>
          {baseInfo && baseInfo.balanceBase != null && account.currency !== baseCurrency && (
            <div className="acc-approx">≈ {formatMoney(baseInfo.balanceBase, baseCurrency)}</div>
          )}

          {mode === "adjust" && (
            <form
              className="acc-edit"
              onSubmit={(e) => {
                e.preventDefault();
                onAdjust(target);
                close();
                setTarget("");
              }}
            >
              <label>
                Фактический баланс
                <input type="number" step="0.01" value={target} onChange={(e) => setTarget(e.target.value)} autoFocus />
              </label>
              <p className="acc-muted">Разница запишется отдельной операцией «Корректировка баланса».</p>
              <div className="acc-row">
                <button className="acc-btn lime" type="submit" disabled={target === ""}>Применить</button>
                <button className="acc-btn ghost" type="button" onClick={close}>Отмена</button>
              </div>
            </form>
          )}

          {mode === "delete" && (
            <div className="acc-edit">
              <p className="acc-muted">Удалить счёт «{account.name}»?</p>
              <div className="acc-row">
                <button className="acc-btn danger" onClick={onDelete}>Да, удалить</button>
                <button className="acc-btn ghost" onClick={close}>Отмена</button>
              </div>
            </div>
          )}

          {mode === "view" && (
            <div className="acc-actions">
              <button onClick={() => setMode("adjust")}>Скорректировать</button>
              <button onClick={edit}>Изменить</button>
              <button className="del" onClick={() => setMode("delete")}>Удалить</button>
            </div>
          )}
        </>
      )}
    </article>
  );
}
