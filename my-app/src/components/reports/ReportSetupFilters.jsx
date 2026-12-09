import { CURRENCIES, formatMoney } from "../../lib/currency";
import { depositStatuses, operationTypes } from "./reportSetup";

const accountTypes = { cash: "Наличные", card: "Карта", credit: "Кредитная карта" };
const option = (item) => ({ id: item.id, label: item.name });

function Selection({ label, allLabel, items, selected, onChange }) {
  return (
    <details className="reports-selection">
      <summary><span>{label}</span><small>{selected.length ? `Выбрано: ${selected.length}` : allLabel}</small></summary>
      {items.length > 0 ? (
        <div className="reports-selection-body">
          <button type="button" className="reports-button" aria-pressed={selected.length === 0} onClick={() => onChange([])}>{allLabel}</button>
          <div className="reports-selection-items">
            {items.map(({ id, label: name, detail }) => (
              <label className="reports-check" key={id}>
                <input type="checkbox" checked={selected.includes(id)} onChange={(event) => onChange(event.target.checked
                  ? [...selected, id] : selected.filter((value) => value !== id))} />
                <span>{name}{detail && <small>{detail}</small>}</span>
              </label>
            ))}
          </div>
        </div>
      ) : <p className="reports-selection-empty">Нет доступных вариантов.</p>}
    </details>
  );
}

function Accounts({ accounts, selected, onChange, overview }) {
  return (
    <Selection label={overview ? "Счета и кошельки" : "Счета"} allLabel="Все счета"
      items={accounts.map((account) => ({ ...option(account), detail: `${accountTypes[account.type]} · ${account.currency}` }))}
      selected={selected} onChange={onChange} />
  );
}

function OperationFilters({ data, draft, update, errors }) {
  const categories = data.categories.filter(({ type }) => !draft.operationType || type === draft.operationType);
  const parents = categories.filter(({ parentId }) => parentId == null);
  const children = categories.filter(({ parentId }) => parentId != null);
  const scopedChildren = children.filter(({ parentId }) => !draft.categoryIds.length || draft.categoryIds.includes(parentId));
  const parentsById = new Map(parents.map(({ id, name }) => [id, name]));

  return (
    <>
      <Accounts accounts={data.accounts} selected={draft.accountIds} onChange={(accountIds) => update({ accountIds })} />
      <label>Тип операции
        <select value={draft.operationType} onChange={(event) => {
          const operationType = event.target.value;
          const allowed = data.categories.filter(({ type }) => !operationType || operationType === type);
          const ids = new Set(allowed.map(({ id }) => id));
          update({ operationType, categoryIds: draft.categoryIds.filter((id) => ids.has(id)),
            subcategoryIds: draft.subcategoryIds.filter((id) => ids.has(id)) });
        }}>
          <option value="">Все типы</option>
          {Object.entries(operationTypes).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
        </select>
      </label>
      {draft.operationType !== "transfer" && (
        <div className="reports-setup-columns">
          <Selection label="Категории" allLabel="Все категории" items={parents.map(option)} selected={draft.categoryIds}
            onChange={(categoryIds) => {
              const allowed = new Set(children.filter(({ parentId }) => !categoryIds.length || categoryIds.includes(parentId)).map(({ id }) => id));
              update({ categoryIds, subcategoryIds: draft.subcategoryIds.filter((id) => allowed.has(id)) });
            }} />
          <Selection label="Подкатегории" allLabel="Все подкатегории"
            items={scopedChildren.map((item) => ({ ...option(item), detail: parentsById.get(item.parentId) }))}
            selected={draft.subcategoryIds} onChange={(subcategoryIds) => update({ subcategoryIds })} />
        </div>
      )}
      <div className="reports-setup-columns">
        <label>Сумма от, {draft.currency}
          <input inputMode="decimal" value={draft.minAmount} onChange={(event) => update({ minAmount: event.target.value })}
            aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? "reports-amount-error" : undefined} />
        </label>
        <label>Сумма до, {draft.currency}
          <input inputMode="decimal" value={draft.maxAmount} onChange={(event) => update({ maxAmount: event.target.value })}
            aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? "reports-amount-error" : undefined} />
        </label>
      </div>
      {errors.amount && <p className="reports-field-error" id="reports-amount-error">{errors.amount}</p>}
    </>
  );
}

function BudgetFilters({ categories, draft, update, baseCurrency }) {
  const budgets = categories.filter(({ type, parentId, budget }) => type === "expense" && parentId == null && Number(budget) > 0);
  const scoped = budgets.filter(({ id }) => !draft.categoryIds.length || draft.categoryIds.includes(id));
  return (
    <>
      <div className="reports-setup-columns">
        <Selection label="Категории бюджетов" allLabel="Все категории" items={budgets.map(option)} selected={draft.categoryIds}
          onChange={(categoryIds) => update({ categoryIds, budgetIds: draft.budgetIds.filter((id) => !categoryIds.length || categoryIds.includes(id)) })} />
        <Selection label="Бюджеты" allLabel="Все бюджеты" selected={draft.budgetIds}
          items={scoped.map((item) => ({ ...option(item), detail: `${formatMoney(item.budget, baseCurrency)} / мес.` }))}
          onChange={(budgetIds) => update({ budgetIds })} />
      </div>
      <label className="reports-check">
        <input type="checkbox" checked={draft.exceededOnly} onChange={(event) => update({ exceededOnly: event.target.checked })} />
        Только бюджеты с превышенными лимитами
      </label>
    </>
  );
}

function DepositFilters({ deposits, draft, update }) {
  const matches = ({ currency, status }, depositCurrency, depositStatus) => (
    (!depositCurrency || currency === depositCurrency) && (!depositStatus || status === depositStatus)
  );
  const scoped = deposits.filter((item) => matches(item, draft.depositCurrency, draft.depositStatus));
  function changeScope(depositCurrency, depositStatus) {
    const ids = new Set(deposits.filter((item) => matches(item, depositCurrency, depositStatus)).map(({ id }) => id));
    update({ depositCurrency, depositStatus, depositIds: draft.depositIds.filter((id) => ids.has(id)) });
  }
  return (
    <>
      <div className="reports-setup-columns">
        <label>Валюта вклада
          <select value={draft.depositCurrency} onChange={(event) => changeScope(event.target.value, draft.depositStatus)}>
            <option value="">Все валюты</option>
            {CURRENCIES.map(({ code }) => <option key={code}>{code}</option>)}
          </select>
        </label>
        <label>Статус вклада
          <select value={draft.depositStatus} onChange={(event) => changeScope(draft.depositCurrency, event.target.value)}>
            <option value="">Все статусы</option>
            {Object.entries(depositStatuses).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
          </select>
        </label>
      </div>
      <Selection label="Вклады" allLabel="Все вклады" selected={draft.depositIds}
        items={scoped.map((item) => ({ ...option(item), detail: `${item.currency} · ${depositStatuses[item.status]}` }))}
        onChange={(depositIds) => update({ depositIds })} />
    </>
  );
}

export default function ReportSetupFilters({ type, draft, data, update, errors, baseCurrency }) {
  switch (type) {
    case "overview": return <Accounts accounts={data.accounts} selected={draft.accountIds} onChange={(accountIds) => update({ accountIds })} overview />;
    case "operations": return <OperationFilters data={data} draft={draft} update={update} errors={errors} />;
    case "budget": return <BudgetFilters categories={data.categories} draft={draft} update={update} baseCurrency={baseCurrency} />;
    case "deposits": return <DepositFilters deposits={data.deposits} draft={draft} update={update} />;
  }
}
