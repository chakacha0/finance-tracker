import "../../style/TransactionStats.css";
import { financialRows } from "../../lib/analytics";
import { useCurrency, useMoney } from "../../lib/currency";

export default function TransactionStats({ items, totalBalance }) {
  const fmt = useMoney();
  const base = useCurrency();
  const financial = financialRows(items, base);
  let income = 0;
  let expense = 0;
  let missing = 0;
  for (const row of financial) {
    if (row.amount === null) missing += 1;
    else if (row.type === "income") income += row.amount;
    else expense += row.amount;
  }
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
      {missing > 0 && (
        <p className="stats-warning">
          Для {missing} операций не удалось получить курс валюты, они не учтены в итогах.
        </p>
      )}
    </section>
  );
}
