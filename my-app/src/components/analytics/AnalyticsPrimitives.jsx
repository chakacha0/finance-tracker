import { Link } from "react-router-dom";
import { formatMoney } from "../../lib/currency";

export function Metrics({ entries }) {
  return (
    <dl className="analytics-metrics">
      {entries.map(([label, value, tone]) => (
        <div className={tone} key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EmptyReport({ children, to, link }) {
  return (
    <div className="analytics-panel analytics-empty">
      <p>{children}</p>
      {to && <Link to={to}>{link}</Link>}
    </div>
  );
}

export function CurrencyAmounts({ amounts }) {
  return (
    <ul className="analytics-currencies">
      {amounts.map(([currency, value]) => (
        <li key={currency}><span>{currency}</span> <b>{formatMoney(value, currency)}</b></li>
      ))}
    </ul>
  );
}

export function Progress({ value, label, tone }) {
  const percent = Math.max(0, Math.min(100, value));
  return (
    <div
      className={`analytics-progress ${tone || ""}`}
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuetext={`${Math.round(value)}%`}
    >
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}
