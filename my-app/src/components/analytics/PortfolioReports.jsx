import { Link } from "react-router-dom";
import { formatMoney } from "../../lib/currency";
import { groupAmountsByCurrency } from "../../lib/analytics";
import { fmtDate, reminderInfo } from "../credits/creditUtils";
import { CurrencyAmounts, EmptyReport, Metrics, Progress } from "./AnalyticsPrimitives";

export function SavingsReport({ data }) {
  const { banks, baseCurrency } = data;
  const complete = banks.filter(({ current, goal }) => current >= goal).length;
  const missing = banks.some(({ baseAmount }) => baseAmount == null);
  const totals = groupAmountsByCurrency(banks, (bank) => bank.current);
  const total = banks.reduce((sum, bank) => sum + (bank.baseAmount ?? 0), 0);

  return (
    <>
      <header className="analytics-section-heading"><h2>Накопления</h2><Link to="/piggy">К копилкам</Link></header>
      {banks.length ? (
        <>
          <Metrics entries={[
            ["Всего в доступных копилках", missing ? "—" : formatMoney(total, baseCurrency), "analytics-accent"],
            ["Копилок", banks.length],
            ["Целей достигнуто", complete],
            ["В процессе", banks.length - complete],
          ]} />
          {missing && <p className="analytics-note">Курс недоступен. Итоги показаны по валютам.</p>}
          {(missing || totals.some(([currency]) => currency !== baseCurrency)) && (
            <section className="analytics-panel"><h3>Накоплено по валютам</h3><CurrencyAmounts amounts={totals} /></section>
          )}
          <div className="analytics-grid">
            {banks.map((bank) => {
              const { id, name, current, goal, currency } = bank;
              const percent = goal > 0 ? current / goal * 100 : 0;
              return (
                <article key={id} className="analytics-panel analytics-progress-card">
                  <h3>{name}</h3>
                  <p>{formatMoney(current, currency)} из {formatMoney(goal, currency)}</p>
                  <Progress value={percent} label={`Накоплено в копилке «${name}»`} />
                  <strong>{current >= goal ? `Цель достигнута · ${Math.round(percent)}%` : `Осталось ${formatMoney(goal - current, currency)}`}</strong>
                </article>
              );
            })}
          </div>
        </>
      ) : <EmptyReport>В доступных копилках пока нет накоплений. Создайте копилку или вступите в общую.</EmptyReport>}
    </>
  );
}

export function DepositsReport({ data }) {
  const { deposits, summary } = data;
  const active = deposits.filter(({ status }) => status === "active");
  const nearest = active.filter(({ mature }) => !mature).sort((a, b) => a.endDate.localeCompare(b.endDate))[0];
  const { earned, expected, baseCurrency, byCurrency } = summary;
  const missing = earned == null || expected == null;

  return (
    <>
      <header className="analytics-section-heading"><h2>Вклады</h2><Link to="/deposits">К вкладам</Link></header>
      {deposits.length ? (
        <>
          <Metrics entries={[
            ["Начислено процентов", missing ? "—" : formatMoney(earned, baseCurrency), "analytics-accent"],
            ["Прогноз до конца срока", missing ? "—" : formatMoney(expected, baseCurrency)],
            ["Открыто вкладов", active.length],
            ["Ближайшее окончание", nearest ? fmtDate(nearest.endDate) : "—"],
          ]} />
          {missing && <p className="analytics-note">Курс недоступен. Итоги показаны по валютам.</p>}
          {(missing || byCurrency.some(({ currency }) => currency !== baseCurrency)) && (
            <section className="analytics-panel">
              <h3>Проценты по валютам</h3>
              <ul className="analytics-currencies">
                {byCurrency.map(({ currency, earned: paid, expected: projected }) => (
                  <li key={currency}>
                    <b>{currency}</b><span>Начислено {formatMoney(paid, currency)}</span><span>Прогноз {formatMoney(projected, currency)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="analytics-grid">
            {deposits.map(({ id, name, annualRate, currency, endDate, status, mature, earned, expected }) => (
              <article key={id} className="analytics-panel analytics-progress-card">
                <h3>{name}</h3>
                <p>{status === "closed" ? "Закрыт" : mature ? "Срок истёк" : `До ${fmtDate(endDate)} · ${annualRate}% годовых`}</p>
                <p>Начислено <strong>{formatMoney(earned, currency)}</strong></p>
                {status === "active" && <p>Прогноз <strong>{formatMoney(expected, currency)}</strong></p>}
              </article>
            ))}
          </div>
        </>
      ) : <EmptyReport>Открытых и закрытых вкладов пока нет.</EmptyReport>}
    </>
  );
}

export function CreditsReport({ data }) {
  const { loans, summary } = data;
  const active = loans.filter(({ status }) => status === "active");
  const { baseCurrency, totalDebt, monthlyTotal, closedCount, overdueCount, nearest, incomplete } = summary;
  const byCurrency = groupAmountsByCurrency(active, (loan) => loan.balance);

  return (
    <>
      <header className="analytics-section-heading"><h2>Кредиты</h2><Link to="/credits">К кредитам</Link></header>
      {loans.length ? (
        <>
          <Metrics entries={[
            ["Остаток долга", incomplete ? "—" : formatMoney(totalDebt, baseCurrency), "analytics-accent"],
            ["Платежи в месяц", incomplete ? "—" : formatMoney(monthlyTotal, baseCurrency)],
            ["Погашено кредитов", closedCount],
            ["Просрочено", overdueCount, overdueCount ? "analytics-over" : undefined],
          ]} />
          {nearest && (
            <section className="analytics-panel analytics-callout">
              <h3>Следующий по графику</h3>
              <p>{nearest.name} · {fmtDate(nearest.date)} · <b>{formatMoney(nearest.amount, nearest.currency)}</b></p>
            </section>
          )}
          {incomplete && <p className="analytics-note">Курс недоступен. Остатки долга показаны по валютам.</p>}
          {(incomplete || byCurrency.some(([currency]) => currency !== baseCurrency)) && (
            <section className="analytics-panel"><h3>Долг по валютам</h3><CurrencyAmounts amounts={byCurrency} /></section>
          )}
          <div className="analytics-grid">
            {loans.map((loan) => {
              const { id, name, balance, currency, paidPercent, interestLeft, status } = loan;
              const { cls, text } = reminderInfo(loan);
              const tone = cls === "over" ? "analytics-over" : undefined;
              return (
                <article key={id} className={`analytics-panel analytics-progress-card ${tone || ""}`}>
                  <h3>{name}</h3>
                  <p>{text}</p>
                  <Progress value={paidPercent} label={`Погашено по кредиту «${name}»`} tone={tone} />
                  <strong>Погашено {paidPercent}%</strong>
                  {status === "active" && <p>Остаток {formatMoney(balance, currency)} · ещё процентов {formatMoney(interestLeft, currency)}</p>}
                </article>
              );
            })}
          </div>
        </>
      ) : <EmptyReport>Кредитов пока нет.</EmptyReport>}
    </>
  );
}
