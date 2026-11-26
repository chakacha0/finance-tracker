import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { CURRENCIES } from "../../lib/currency";
import "../../style/Auth.css";

// Страница «Личная информация»
export default function ProfilePage() {
  const { user, logout, removeAccount, changeCurrency } = useAuth();
  const [currencyBusy, setCurrencyBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const registered = new Date(user.createdAt).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const onCurrency = async (e) => {
    setCurrencyBusy(true);
    setError("");
    try {
      await changeCurrency(e.target.value);
    } catch (err) {
      setError(err.message);
    } finally {
      setCurrencyBusy(false);
    }
  };

  const onDelete = async () => {
    setBusy(true);
    setError("");
    try {
      // после удаления user станет null и RequireAuth отправит на /login
      await removeAccount();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="profile-page">
      <h1 className="profile-title">Личная информация</h1>

      <div className="profile-grid">
        <section className="profile-card">
          <div className="profile-avatar">
            {user.email.charAt(0).toUpperCase()}
          </div>
          <div className="profile-label">Email</div>
          <div className="profile-value">{user.email}</div>

          <div className="profile-label">Дата регистрации</div>
          <div className="profile-value">{registered}</div>

          <div className="profile-label">ID пользователя</div>
          <div className="profile-value">#{user.id}</div>
        </section>

        <section className="profile-card">
          <h2>Основная валюта</h2>
          <select
            className="profile-select"
            value={user.baseCurrency}
            onChange={onCurrency}
            disabled={currencyBusy}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
          <p className="profile-hint">
            В этой валюте показываются суммы и статистика. Пока суммы не
            пересчитываются: меняется только подпись.
          </p>
        </section>

        <section className="profile-card profile-actions">
          <h2>Управление аккаунтом</h2>

          {error && <div className="auth-error">{error}</div>}

          <button className="btn-violet" onClick={logout}>
            Выйти из аккаунта
          </button>

          {!confirming ? (
            <button className="btn-danger" onClick={() => setConfirming(true)}>
              Удалить аккаунт
            </button>
          ) : (
            <div className="profile-confirm">
              <p>Аккаунт будет удалён без возможности восстановления.</p>
              <div className="profile-confirm-row">
                <button className="btn-danger" onClick={onDelete} disabled={busy}>
                  {busy ? "Удаляю…" : "Да, удалить"}
                </button>
                <button
                  className="btn-ghost"
                  onClick={() => setConfirming(false)}
                  disabled={busy}
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}