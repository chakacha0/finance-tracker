import { useEffect, useState } from "react";
import { fetchAdminStats } from "../../api";
import "../../style/Admin.css";

const money = (n, cur) =>
  `${n.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;

const monthLabel = (key) =>
  new Date(`${key}-01T00:00:00`).toLocaleDateString("ru-RU", { month: "short" });

export default function AdminStats() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetchAdminStats()
      .then((d) => !cancelled && setStats(d))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <div className="adm-page">
        <h1 className="adm-title">Статистика приложения</h1>
        <div className="adm-error">{error}</div>
      </div>
    );
  }
  if (!stats) {
    return (
      <div className="adm-page">
        <h1 className="adm-title">Статистика приложения</h1>
        <div className="adm-muted">Загрузка…</div>
      </div>
    );
  }

  const tiles = [
    { label: "Пользователей", value: stats.users },
    { label: "Операций", value: stats.transactions },
    { label: "Копилок", value: stats.piggyBanks },
    { label: "Взносов в копилки", value: stats.deposits },
    { label: "Подключений сейчас", value: stats.online },
  ];

  const maxReg = Math.max(1, ...stats.registrations.map((r) => r.count));

  return (
    <div className="adm-page">
      <h1 className="adm-title">Статистика приложения</h1>

      <div className="adm-tiles">
        {tiles.map((t) => (
          <div key={t.label} className="adm-tile">
            <div className="adm-tile-label">{t.label}</div>
            <div className="adm-tile-value">{t.value}</div>
          </div>
        ))}
      </div>

      <div className="adm-tiles adm-tiles-money">
        <div className="adm-tile">
          <div className="adm-tile-label">Доходы всех пользователей</div>
          <div className="adm-tile-value">{money(stats.income, "BYN")}</div>
        </div>
        <div className="adm-tile">
          <div className="adm-tile-label">Расходы всех пользователей</div>
          <div className="adm-tile-value">{money(stats.expense, "BYN")}</div>
        </div>
        <div className="adm-tile adm-tile-lime">
          <div className="adm-tile-label">Накоплено в копилках</div>
          <div className="adm-tile-value">{money(stats.piggySaved, "BYN")}</div>
        </div>
      </div>

      <section className="adm-card">
        <h2>Регистрации по месяцам</h2>
        <div className="adm-bars">
          {stats.registrations.map((r) => (
            <div key={r.month} className="adm-bar-col">
              <div className="adm-bar-value">{r.count}</div>
              <div className="adm-bar-track">
                <div
                  className="adm-bar"
                  style={{ height: `${(r.count / maxReg) * 100}%` }}
                />
              </div>
              <div className="adm-bar-label">{monthLabel(r.month)}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}