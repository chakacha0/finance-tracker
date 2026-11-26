import { useEffect, useState } from "react";
import { deleteAdminUser, fetchAdminUsers } from "../../api";
import { useAuth } from "../../context/AuthContext";
import "../../style/Admin.css";

const fmtDate = (d) =>
  new Date(d).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

export default function AdminUsers() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmId, setConfirmId] = useState(null); // кого сейчас подтверждаем к удалению
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchAdminUsers()
      .then((data) => !cancelled && setUsers(data))
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const remove = async (id) => {
    setBusyId(id);
    setError("");
    try {
      await deleteAdminUser(id);
      setUsers((prev) => prev.filter((u) => u.id !== id));
      setConfirmId(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="adm-page">
      <h1 className="adm-title">Пользователи</h1>
      <p className="adm-sub">Всего: {users.length}</p>

      {error && <div className="adm-error">{error}</div>}
      {loading && <div className="adm-muted">Загрузка…</div>}

      <ul className="adm-list">
        {users.map((u) => {
          const isMe = u.id === me.id;
          const isAdmin = u.role === "admin";
          return (
            <li key={u.id} className="adm-row">
              <div className="adm-avatar">{u.email.charAt(0).toUpperCase()}</div>

              <div className="adm-main">
                <div className="adm-email">
                  {u.email}
                  {isAdmin && <span className="adm-badge">админ</span>}
                  {isMe && <span className="adm-badge adm-badge-me">это вы</span>}
                </div>
                <div className="adm-meta">
                  Регистрация: {fmtDate(u.createdAt)} · Операций: {u.transactionsCount}
                </div>
              </div>

              <div className="adm-actions">
                {!isMe && !isAdmin && confirmId !== u.id && (
                  <button className="adm-btn-danger" onClick={() => setConfirmId(u.id)}>
                    Удалить
                  </button>
                )}
                {confirmId === u.id && (
                  <>
                    <button
                      className="adm-btn-danger"
                      disabled={busyId === u.id}
                      onClick={() => remove(u.id)}
                    >
                      {busyId === u.id ? "Удаляю…" : "Да, удалить"}
                    </button>
                    <button
                      className="adm-btn-ghost"
                      disabled={busyId === u.id}
                      onClick={() => setConfirmId(null)}
                    >
                      Отмена
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}