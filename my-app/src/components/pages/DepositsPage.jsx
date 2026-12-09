import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchAccounts } from "../../api/accounts";
import { createDeposit, deleteDeposit, fetchDeposit, fetchDeposits, moveDepositFunds, updateDeposit } from "../../api/deposits";
import { CURRENCIES, formatMoney, useCurrency } from "../../lib/currency";
import "../../style/Deposits.css";

const KINDS = {
  classic: "Классический",
  replenishable: "С пополнением",
  withdrawable: "С частичным снятием",
  savings: "С пополнением и снятием",
};
const PAYOUT_TYPES = {
  capitalization: "Капитализация",
  monthly: "Ежемесячно на счёт",
  end: "В конце срока",
};
const OPERATIONS = {
  open: "Открытие вклада",
  topup: "Пополнение",
  withdraw: "Снятие",
  capitalize: "Капитализация процентов",
  payout: "Выплата процентов",
  close: "Возврат остатка на счёт",
};
const ACTIONS = {
  topup: "Пополнить",
  withdraw: "Вывести на счёт",
  close: "Закрыть вклад",
  edit: "Редактировать",
  delete: "Удалить из списка",
};
const formatDate = (date) => new Date(date).toLocaleDateString("ru-RU", { timeZone: "UTC" });
const statusText = (deposit) => {
  if (deposit.status === "closed") return "Закрыт";
  return deposit.mature ? "Срок истёк" : "Активен";
};

function DepositSummary({ summary }) {
  const { baseCurrency, earned, expected, byCurrency } = summary;
  const totalsAvailable = earned != null && expected != null;
  return (
    <section className="dep-summary" aria-labelledby="dep-summary-title">
      <h2 id="dep-summary-title">Выгода по всем вкладам</h2>
      {totalsAvailable ? (
        <dl className="dep-metrics">
          <div><dt>Начислено на сегодня</dt><dd>{formatMoney(earned, baseCurrency)}</dd></div>
          <div><dt>Прогноз до конца срока</dt><dd>{formatMoney(expected, baseCurrency)}</dd></div>
        </dl>
      ) : (
        <p className="dep-muted">Курс недоступен. Итоги показаны по валютам.</p>
      )}
      {(!totalsAvailable || byCurrency.some((row) => row.currency !== baseCurrency)) && (
        <ul className="dep-currencies">
          {byCurrency.map((row) => (
            <li key={row.currency}>
              <strong>{row.currency}</strong>
              <span>Начислено {formatMoney(row.earned, row.currency)}</span>
              <span>Прогноз {formatMoney(row.expected, row.currency)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AccountField({ accounts, name = "accountId", label = "Счёт", defaultValue = "", required = true }) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={defaultValue} required={required}>
        <option value="" disabled>Выберите счёт</option>
        {accounts.map((account) => (
          <option value={account.id} key={account.id}>
            {account.name} · {formatMoney(account.balance, account.currency)}
          </option>
        ))}
      </select>
    </label>
  );
}

function NoAccount() {
  return <p className="dep-muted">Подходящих счетов нет. Создайте счёт в разделе <Link to="/accounts">«Счета»</Link>.</p>;
}

function DepositForm({ title, children, submitLabel, onSubmit, onCancel, disabled, danger }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      await onSubmit(form);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="dep-form dep-panel" onSubmit={submit}>
      <h2>{title}</h2>
      {children}
      {error && <p className="dep-error" role="alert">{error}</p>}
      <div className="dep-actions">
        <button type="submit" className={danger ? "dep-btn danger" : "dep-btn primary"} disabled={disabled || busy}>
          {busy ? "Сохраняю…" : submitLabel}
        </button>
        <button type="button" className="dep-btn" onClick={onCancel} disabled={busy}>Отмена</button>
      </div>
    </form>
  );
}

function CreateForm({ onSubmit, onCancel }) {
  const baseCurrency = useCurrency();
  return (
    <DepositForm
      title="Новый вклад"
      submitLabel="Открыть вклад"
      onCancel={onCancel}
      onSubmit={(form) => onSubmit({ ...form, revocable: form.revocable === "on" })}
    >
      <label>Название<input name="name" maxLength={60} required placeholder="Например, На отпуск" /></label>
      <div className="dep-fields">
        <label>
          Валюта вклада
          <select name="currency" defaultValue={baseCurrency} required>
            {CURRENCIES.map(({ code }) => <option key={code} value={code}>{code}</option>)}
          </select>
        </label>
        <label>Первоначальная сумма
          <input name="amount" type="number" min="0" max="1000000000" step="0.01" defaultValue="0" required />
        </label>
      </div>
      <p className="dep-muted">Сколько уже лежит на вкладе. При открытии деньги со счетов не списываются.</p>
      <div className="dep-fields">
        <label>Ставка, % годовых<input name="annualRate" type="number" min="0" max="100" step="0.001" required /></label>
        <label>Срок, месяцев<input name="termMonths" type="number" min="1" max="120" defaultValue="12" required /></label>
      </div>
      <div className="dep-fields">
        <label>
          Тип вклада
          <select name="kind" defaultValue="savings">
            {Object.entries(KINDS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>
          Выплата процентов
          <select name="payoutType">
            {Object.entries(PAYOUT_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      <label className="dep-check"><input name="revocable" type="checkbox" defaultChecked /> Разрешить досрочное закрытие</label>
    </DepositForm>
  );
}

function DepositCard({ deposit, onOpen }) {
  const { name, currency, balance, earned, expected, annualRate, endDate } = deposit;
  return (
    <article className="dep-panel dep-card">
      <header>
        <h2>{name}</h2>
        <span className="dep-status">{statusText(deposit)}</span>
      </header>
      <p className="dep-muted">{annualRate}% годовых · до {formatDate(endDate)}</p>
      <dl className="dep-metrics">
        <div><dt>На вкладе</dt><dd>{formatMoney(balance, currency)}</dd></div>
        <div><dt>Начислено</dt><dd>{formatMoney(earned, currency)}</dd></div>
        {deposit.status === "active" && <div><dt>Прогноз</dt><dd>{formatMoney(expected, currency)}</dd></div>}
      </dl>
      <button type="button" className="dep-btn" onClick={onOpen} aria-label={`Подробнее о вкладе «${name}»`}>Подробнее</button>
    </article>
  );
}

function DepositDetails({ detail, accounts, onChange, onDelete }) {
  const { deposit, operations } = detail;
  const [action, setAction] = useState("");
  const eligible = accounts.filter(({ currency }) => currency === deposit.currency);
  const active = deposit.status === "active";
  const monthlyPayout = active && deposit.payoutType === "monthly";
  const choices = [
    ["topup", deposit.canTopUp], ["withdraw", deposit.canWithdraw], ["close", deposit.canClose],
    ["edit", true], ["delete", !active],
  ].filter(([, show]) => show);
  const accountName = (id) => accounts.find((account) => account.id === id)?.name;
  const money = (amount) => formatMoney(amount, deposit.currency);
  const defaultAccount = eligible.find((account) => account.id === deposit.payoutAccountId)?.id;

  async function submit(form) {
    if (action === "delete") {
      await deleteDeposit(deposit.id);
      onDelete();
      return;
    }
    const updated = action === "edit"
      ? await updateDeposit(deposit.id, {
        name: form.name,
        ...(form.payoutAccountId ? { payoutAccountId: form.payoutAccountId } : {}),
      })
      : await moveDepositFunds(deposit.id, { ...form, kind: action });
    onChange(updated);
    setAction("");
  }

  return (
    <>
      <section className="dep-panel dep-details">
        <p className="dep-muted">{statusText(deposit)} · {KINDS[deposit.kind]}</p>
        <dl className="dep-metrics">
          <div><dt>На вкладе</dt><dd>{money(deposit.balance)}</dd></div>
          <div><dt>Начислено</dt><dd>{money(deposit.earned)}</dd></div>
          <div><dt>{active ? "Прогноз до конца срока" : "Итоговая выгода"}</dt><dd>{money(deposit.expected)}</dd></div>
        </dl>
        <p className="dep-muted">
          {deposit.annualRate}% годовых · {formatDate(deposit.startDate)} — {formatDate(deposit.endDate)} · {PAYOUT_TYPES[deposit.payoutType]}
        </p>
        {monthlyPayout && (deposit.payoutAccountId ? (
          <p className="dep-muted">Счёт для ежемесячных выплат: {accountName(deposit.payoutAccountId) || "загрузка…"}</p>
        ) : (
          <p className="dep-muted">Проценты пока остаются на вкладе. Счёт для ежемесячных выплат можно указать при редактировании.</p>
        ))}
        {!action && (
          <div className="dep-actions">
            {choices.map(([key]) => (
              <button type="button" className={key === "delete" ? "dep-btn danger" : "dep-btn"} key={key} onClick={() => setAction(key)}>
                {ACTIONS[key]}
              </button>
            ))}
          </div>
        )}
      </section>
      {action && (
        <DepositForm
          key={action}
          title={ACTIONS[action]}
          submitLabel={action === "edit" ? "Сохранить" : ACTIONS[action]}
          danger={action === "delete"}
          disabled={!eligible.length && !["edit", "delete"].includes(action)}
          onSubmit={submit}
          onCancel={() => setAction("")}
        >
          {action === "edit" ? (
            <>
              <label>Название<input name="name" defaultValue={deposit.name} required maxLength={60} /></label>
              {monthlyPayout && eligible.length > 0 && (
                <AccountField
                  name="payoutAccountId"
                  label="Счёт для ежемесячных выплат"
                  accounts={eligible}
                  defaultValue={defaultAccount}
                  required={false}
                />
              )}
            </>
          ) : action === "delete" ? (
            <p className="dep-muted">Вклад исчезнет из списка и итогов. История движений по счетам сохранится.</p>
          ) : (
            <>
              {eligible.length ? (
                <AccountField label={action === "topup" ? "Пополнить со счёта" : "Зачислить на счёт"} accounts={eligible} />
              ) : <NoAccount />}
              {action === "close" ? (
                <div>
                  <p>К переводу на счёт: <strong>{money(deposit.closeAmount)}</strong></p>
                  {!deposit.mature && <p className="dep-muted">При досрочном закрытии ещё не выплаченные проценты пересчитываются по ставке до 0,1% годовых.</p>}
                </div>
              ) : (
                <label>Сумма, {deposit.currency}
                  <input
                    name="amount"
                    type="number"
                    min="0.01"
                    max={action === "withdraw" ? Math.min(Math.round(deposit.balance * 100 - 1) / 100, 1e9) : 1e9}
                    step="0.01"
                    required
                  />
                </label>
              )}
            </>
          )}
        </DepositForm>
      )}
      <section className="dep-panel">
        <h2>История вклада</h2>
        <ul className="dep-history">
          {operations.map((operation) => (
            <li key={operation.id}>
              <span><strong>{OPERATIONS[operation.kind]}</strong>
                <small>{[formatDate(operation.date), accountName(operation.accountId)].filter(Boolean).join(" · ")}</small>
              </span>
              <strong>{money(operation.amount)}</strong>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export default function DepositsPage() {
  const [data, setData] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [detail, setDetail] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [revision, setRevision] = useState(0);

  function refresh() {
    setError("");
    setDetailError("");
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchDeposits(controller.signal).then((value) => {
      if (!controller.signal.aborted) setData(value);
    }).catch((err) => {
      if (!controller.signal.aborted) setError(err.message);
    });
    fetchAccounts(controller.signal).then((list) => {
      if (!controller.signal.aborted) setAccounts(list);
    }).catch((err) => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (selectedId == null) return;
    const controller = new AbortController();
    fetchDeposit(selectedId, controller.signal).then((value) => {
      if (!controller.signal.aborted) setDetail(value);
    }).catch((err) => {
      if (!controller.signal.aborted) setDetailError(err.message);
    });
    return () => controller.abort();
  }, [selectedId, revision]);

  function openDeposit(id) {
    setDetail(null);
    setDetailError("");
    setSelectedId(id);
  }

  async function create(form) {
    const deposit = await createDeposit(form);
    setCreating(false);
    openDeposit(deposit.id);
    refresh();
  }

  const current = detail?.deposit.id === selectedId ? detail : null;

  return (
    <div className="dep">
      {selectedId == null ? (
        <header className="dep-top">
          <h1>Вклады</h1>
          {!creating && <button type="button" className="dep-btn primary" onClick={() => setCreating(true)}>+ Новый вклад</button>}
        </header>
      ) : (
        <header className="dep-top">
          <button type="button" className="dep-btn" onClick={() => openDeposit(null)}>← К вкладам</button>
          {current && <h1>{current.deposit.name}</h1>}
        </header>
      )}
      {(error || detailError) && (
        <div>
          <p className="dep-error" role="alert">{detailError || error}</p>
          <button type="button" className="dep-btn" onClick={refresh}>Повторить загрузку</button>
        </div>
      )}
      {selectedId != null ? (
        current ? (
          <DepositDetails
            key={selectedId}
            detail={current}
            accounts={accounts}
            onChange={(deposit) => {
              setDetail((value) => value?.deposit.id === deposit.id ? { ...value, deposit } : value);
              refresh();
            }}
            onDelete={() => { openDeposit(null); refresh(); }}
          />
        ) : !detailError && <p className="dep-muted" role="status">Загрузка вклада…</p>
      ) : (
        <>
          {creating && <CreateForm onSubmit={create} onCancel={() => setCreating(false)} />}
          {data && <DepositSummary summary={data.summary} />}
          {data?.deposits.length === 0 && !creating && <p className="dep-panel dep-muted">Вкладов пока нет.</p>}
          {!data && !error && <p className="dep-muted" role="status">Загрузка вкладов…</p>}
          {data?.deposits.length > 0 && (
            <div className="dep-grid">
              {data.deposits.map((deposit) => (
                <DepositCard key={deposit.id} deposit={deposit} onOpen={() => openDeposit(deposit.id)} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
