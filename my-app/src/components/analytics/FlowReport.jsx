import { useState } from "react";
import { budgetReport, financialRows, flowReport } from "../../lib/analytics";
import { currencySymbol, formatMoney } from "../../lib/currency";
import { EmptyReport, Metrics, Progress } from "./AnalyticsPrimitives";

const COLORS = ["#6d3fc0", "#95b947", "#ce77a5", "#627ecc", "#d59845", "#a195b8"];
const CIRCUMFERENCE = 2 * Math.PI * 42;
const monthYear = (date) => date.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });

function CategoryChart({ groups, currency, total }) {
  const [selected, setSelected] = useState(null);
  const visible = groups.length > COLORS.length ? groups.slice(0, 5) : groups;
  const others = groups.length > COLORS.length ? groups.slice(5) : [];
  const segments = visible.map(([name, amount], index) => ({ id: index, name, amount, color: COLORS[index] }));
  if (others.length) {
    segments.push({ id: 5, name: "Остальные", amount: others.reduce((sum, [, amount]) => sum + amount, 0), color: COLORS[5] });
  }
  const active = segments.find((segment) => segment.id === selected);
  const arcs = segments.map((segment, index) => ({
    ...segment,
    length: CIRCUMFERENCE * segment.amount / total,
    offset: CIRCUMFERENCE * segments.slice(0, index).reduce((sum, previous) => sum + previous.amount, 0) / total,
  }));

  return (
    <section className="analytics-panel">
      <h3>По категориям</h3>
      <div className="analytics-donut">
        <div className="analytics-ring">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <g transform="rotate(-90 50 50)">
              {arcs.map(({ id, color, length, offset: gap }) => (
                <circle key={id} cx="50" cy="50" r="42" fill="none" stroke={color} strokeWidth="13"
                  opacity={active && active.id !== id ? .3 : 1}
                  strokeDasharray={`${length} ${Math.max(0, CIRCUMFERENCE - length)}`}
                  strokeDashoffset={-gap}
                />
              ))}
            </g>
          </svg>
          <div className="analytics-ring-label" aria-live="polite">
            <span>{active?.name || "Всего"}</span>
            <strong>{formatMoney(active?.amount ?? total, currency)}</strong>
          </div>
        </div>
        <ul className="analytics-legend">
          {segments.map(({ id, name, amount, color }) => (
            <li key={id}>
              <button type="button" aria-pressed={selected === id} onClick={() => setSelected(selected === id ? null : id)}>
                <i style={{ backgroundColor: color }} aria-hidden="true" />
                <span>{name}</span>
                <b>{formatMoney(amount, currency)}<small>{Math.round(amount / total * 100)}%</small></b>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {others.length > 0 && (
        <details className="analytics-more">
          <summary>Остальные категории</summary>
          <ul className="analytics-currencies">
            {others.map(([name, amount]) => <li key={name}><span>{name}</span><b>{formatMoney(amount, currency)}</b></li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

function YearChart({ months, currency, type }) {
  const [selected, setSelected] = useState(null);
  const current = months.find((month) => month.key === selected) || months.at(-1);
  const max = Math.max(1, ...months.map((month) => month.amount));
  const monthAmount = (month) => month.missing && !month.amount
    ? "сумма недоступна"
    : formatMoney(month.amount, currency);
  return (
    <section className="analytics-panel">
      <header className="analytics-panel-heading">
        <h3>{type === "expense" ? "Расходы по месяцам" : "Доходы по месяцам"}</h3>
        <span aria-live="polite">
          {monthYear(current.date)} · <b>{monthAmount(current)}</b>
          {current.missing > 0 && current.amount > 0 && " по доступным курсам"}
        </span>
      </header>
      <div className={`analytics-bars ${type}`} role="group" aria-label="Последние 12 месяцев">
        {months.map((month) => (
          <button type="button" key={month.key}
            aria-pressed={current.key === month.key}
            aria-label={`${monthYear(month.date)}, ${monthAmount(month)}${month.missing && month.amount ? ", по доступным курсам" : ""}`}
            onClick={() => setSelected(month.key)}
          >
            <span className="analytics-column" aria-hidden="true" style={{ "--bar-ratio": month.amount / max }} />
            <small>{month.date.toLocaleDateString("ru-RU", { month: "short" }).replace(".", "")}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

export function FlowReport({ data, currency, type }) {
  const report = flowReport(financialRows(data.operations, currency), data.categories, type, data.today);
  const title = type === "expense" ? "Расходы" : "Доходы";
  const period = `${monthYear(report.months[0].date)} — ${monthYear(report.months.at(-1).date)}`;
  const hasAmount = report.count !== report.missing || report.count === 0;
  const format = (amount) => hasAmount ? formatMoney(amount, currency) : "—";
  const largest = report.largest;
  return (
    <>
      <header className="analytics-section-heading"><h2>{title}</h2><p>{period}</p></header>
      <Metrics entries={[
        [`Всего, ${currencySymbol(currency)}`, format(report.total), "analytics-accent"],
        [type === "expense" ? "Крупнейший расход" : "Крупнейший доход", largest ? (
          <>{formatMoney(largest.amount, currency)}<small>{largest.description || largest.category}</small></>
        ) : "—"],
        ["В среднем за месяц", format(report.total / report.months.length)],
        ["Операций", report.count],
      ]} />
      {report.missing > 0 && <p className="analytics-note">Операций без курса: {report.missing}. Суммы рассчитаны по доступным курсам.</p>}
      <div className="analytics-charts">
        {report.total > 0 && report.groups.length > 0
          ? <CategoryChart groups={report.groups} currency={currency} total={report.total} />
          : <EmptyReport>За этот период нет сумм для диаграммы по категориям.</EmptyReport>}
        <YearChart months={report.months} currency={currency} type={type} />
      </div>
    </>
  );
}

export function BudgetReport({ data, currency }) {
  const now = data.today;
  const budgets = budgetReport(financialRows(data.operations, currency), data.categories, now);
  const over = budgets.filter(({ spent, limit }) => spent > limit).length;
  const unchecked = budgets.filter(({ spent, limit, missing }) => spent <= limit && missing > 0).length;
  const missing = budgets.reduce((sum, budget) => sum + budget.missing, 0);
  return (
    <>
      <header className="analytics-section-heading"><h2>Бюджеты</h2><p>{monthYear(now)}</p></header>
      {budgets.length ? (
        <>
          <Metrics entries={[
            ["Общий лимит", formatMoney(budgets.reduce((sum, budget) => sum + budget.limit, 0), currency)],
            ["Потрачено", formatMoney(budgets.reduce((sum, budget) => sum + budget.spent, 0), currency)],
            ["В пределах лимита", budgets.length - over - unchecked],
            ["Превышено", over, over ? "analytics-over" : undefined],
          ]} />
          {missing > 0 && <p className="analytics-note">Операций без курса: {missing}. Для бюджетов с неполными данными указан известный расход.</p>}
          <div className="analytics-grid">
            {budgets.map(({ id, name, limit, spent, missing: unknown }) => {
              const difference = Math.round((limit - spent) * 100) / 100;
              const tone = difference < 0 ? "analytics-over" : spent / limit >= .8 ? "analytics-near" : undefined;
              let status = `Осталось ${formatMoney(difference, currency)}`;
              if (difference < 0) status = `Превышен на ${formatMoney(-difference, currency)}`;
              else if (unknown) status = "Остаток уточняется";
              else if (difference === 0) status = "Лимит исчерпан";
              return (
                <article key={id} className={`analytics-panel analytics-progress-card ${tone || ""}`}>
                  <h3>{name}</h3>
                  <p>{formatMoney(spent, currency)} из {formatMoney(limit, currency)}</p>
                  <Progress value={spent / limit * 100} label={`Использовано по бюджету «${name}»`} tone={tone} />
                  <strong>{status}</strong>
                </article>
              );
            })}
          </div>
        </>
      ) : <EmptyReport to="/categories" link="Перейти к категориям">На этот месяц пока нет бюджетов.</EmptyReport>}
    </>
  );
}
