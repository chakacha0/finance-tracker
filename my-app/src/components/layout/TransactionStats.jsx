import "../../style/TransactionStats.css";
import "../../style/TransactionBudgets.css";

import { amountInBase, currencySymbol, useCurrency, useMoney } from "../../lib/currency";

const COLORS = [
  "#c3e063",
  "#6d3fc0",
  "#b79cf0",
  "#8aa83a",
  "#3a1d73",
  "#d9c9f5",
];

// Основная категория операции: для подкатегории — её родитель
const topCategory = (t, byId) => {
  const c = t.categoryId ? byId[t.categoryId] : null;
  if (!c) return null;
  return c.parentId ? byId[c.parentId] || c : c;
};

// Кольцевая диаграмма: расходы по основным категориям (чистый SVG, без библиотек)
function ExpenseDonut({ items, byId }) {
  const cur = useCurrency();
  const byCat = {};
  items
    .filter((t) => t.type === "expense")
    .forEach((t) => {
      const name = topCategory(t, byId)?.name || t.category || "Без категории";
      byCat[name] = (byCat[name] || 0) + Number(t.amount);
    });

  const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 5);
  const rest = sorted.slice(5).reduce((s, [, v]) => s + v, 0);
  if (rest > 0) top.push(["Другое", rest]);
  const total = top.reduce((s, [, v]) => s + v, 0);

  if (total === 0) return <p className="chart-empty">Расходов пока нет</p>;

  const R = 42;
  const C = 2 * Math.PI * R;
  let offset = 0;

  return (
    <div className="donut">
      <svg viewBox="0 0 100 100" role="img" aria-label="Расходы по категориям">
        <g transform="rotate(-90 50 50)">
          {top.map(([name, value], i) => {
            const len = (value / total) * C;
            const circle = (
              <circle
                key={name}
                cx="50"
                cy="50"
                r={R}
                fill="none"
                stroke={COLORS[i % COLORS.length]}
                strokeWidth="14"
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return circle;
          })}
        </g>
        <text x="50" y="48" textAnchor="middle" className="donut-label">
          всего
        </text>
        <text x="50" y="60" textAnchor="middle" className="donut-total">
          {Math.round(total)} {currencySymbol(cur)}
        </text>
      </svg>

      <ul className="legend">
        {top.map(([name, value], i) => (
          <li key={name}>
            <i style={{ background: COLORS[i % COLORS.length] }} />
            <span>{name}</span>
            <b>{Math.round((value / total) * 100)}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Столбцы: доходы и расходы за последние 6 месяцев
function MonthlyBars({ items }) {
  const fmt = useMoney();
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const list = items.filter((t) => t.date.startsWith(key));
    const sum = (type) =>
      list
        .filter((t) => t.type === type)
        .reduce((s, t) => s + Number(t.amount), 0);
    return {
      key,
      label: d.toLocaleDateString("ru-RU", { month: "short" }).replace(".", ""),
      income: sum("income"),
      expense: sum("expense"),
    };
  });
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expense]));

  return (
    <div>
      <div className="bars">
        {months.map((m) => (
          <div className="bars-col" key={m.key}>
            <div className="bars-pair">
              <span
                className="in"
                style={{ height: `${(m.income / max) * 100}%` }}
                title={`Доходы: ${fmt(m.income)}`}
              />
              <span
                className="out"
                style={{ height: `${(m.expense / max) * 100}%` }}
                title={`Расходы: ${fmt(m.expense)}`}
              />
            </div>
            <small>{m.label}</small>
          </div>
        ))}
      </div>
      <div className="bars-legend">
        <span>
          <i className="in" /> Доходы
        </span>
        <span>
          <i className="out" /> Расходы
        </span>
      </div>
    </div>
  );
}

// Бюджеты на текущий месяц: только основные категории расходов, где бюджет задан.
// Потрачено = расходы самой категории + всех её подкатегорий.
function Budgets({ items, categories, byId }) {
  const fmt = useMoney();
  const budgeted = categories.filter(
    (c) => c.type === "expense" && !c.parentId && c.budget,
  );
  if (budgeted.length === 0) return null;

  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const spentBy = {};
  items
    .filter((t) => t.type === "expense" && t.date.startsWith(monthKey))
    .forEach((t) => {
      const top = topCategory(t, byId);
      if (top) spentBy[top.id] = (spentBy[top.id] || 0) + Number(t.amount);
    });

  return (
    <div className="stats-card chart budgets">
      <h3>Бюджеты на месяц</h3>
      {budgeted.map((c) => {
        const spent = spentBy[c.id] || 0;
        const ratio = spent / c.budget;
        const state = ratio > 1 ? "over" : ratio >= 0.8 ? "warn" : "";
        return (
          <div className={`budget-row ${state}`} key={c.id}>
            <div className="budget-top">
              <b>{c.name}</b>
              <span>
                {fmt(spent)} из {fmt(c.budget)}
              </span>
            </div>
            <div className="budget-bar">
              <i style={{ width: `${Math.min(100, ratio * 100)}%` }} />
            </div>
            {state === "over" && (
              <p className="budget-note">
                Превышен на {fmt(spent - c.budget)}
              </p>
            )}
            {state === "warn" && (
              <p className="budget-note">
                Осталось {fmt(c.budget - spent)}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Принимает операции и категории и сам считает статистику — ничего не знает про список.
// Все суммы переводятся в основную валюту пользователя (baseAmount с сервера).
// totalBalance — общий баланс по счетам в основной валюте (если не передан, считается по операциям).
export default function TransactionStats({ items, categories = [], totalBalance }) {
  const fmt = useMoney();
  const base = useCurrency();
  const byId = Object.fromEntries(categories.map((c) => [c.id, c]));

  // операции, у которых известна сумма в основной валюте; в amount лежит уже пересчитанная сумма
  const converted = items
    .map((t) => ({ ...t, amount: amountInBase(t, base) }))
    .filter((t) => t.amount !== null);
  const missing = items.length - converted.length;

  const income = converted
    .filter((t) => t.type === "income")
    .reduce((s, t) => s + t.amount, 0);
  const expense = converted
    .filter((t) => t.type === "expense")
    .reduce((s, t) => s + t.amount, 0);
  const balance = totalBalance ?? income - expense;

  return (
    <section className="stats">
      <div className="stats-card">
        <span>Операций</span>
        <strong>{items.length}</strong>
      </div>
      <div className="stats-card">
        <span>Доходы</span>
        <strong>{fmt(income)}</strong>
      </div>
      <div className="stats-card">
        <span>Расходы</span>
        <strong>{fmt(expense)}</strong>
      </div>
      <div className={`stats-card balance ${balance < 0 ? "neg" : ""}`}>
        <span>Баланс</span>
        <strong>{fmt(balance)}</strong>
      </div>

      <div className="stats-card chart">
        <h3>Расходы по категориям</h3>
        <ExpenseDonut items={converted} byId={byId} />
      </div>
      <div className="stats-card chart">
        <h3>Последние 6 месяцев</h3>
        <MonthlyBars items={converted} />
      </div>

      <Budgets items={converted} categories={categories} byId={byId} />

      {missing > 0 && (
        <p className="stats-warning">
          Для {missing} операций не удалось получить курс валюты, они не учтены в итогах.
        </p>
      )}
    </section>
  );
}