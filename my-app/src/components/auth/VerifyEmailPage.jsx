import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { verifyEmail } from "../../api/auth";
import ThemeToggle from "../layout/ThemeToggle";
import "../../style/Auth.css";

export default function VerifyEmailPage() {
  const token = useLocation().hash.slice(1);
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const valid = /^[a-f0-9]{64}$/.test(token);

  async function confirm(event) {
    event.preventDefault();
    if (!valid || pending) return;
    setPending(true);
    setError("");
    try {
      await verifyEmail(token, password);
      navigate("/login", { replace: true, state: { notice: "Почта подтверждена. Теперь можно войти." } });
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="auth-page">
      <ThemeToggle />
      <form className="auth-card" onSubmit={confirm}>
        <h1>Подтверждение почты</h1>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {valid ? (
          <>
            <label>Пароль, указанный при регистрации
              <input type="password" autoComplete="current-password" required value={password}
                onChange={(event) => setPassword(event.target.value)} />
            </label>
            <button type="submit" disabled={pending}>{pending ? "Подождите…" : "Подтвердить почту"}</button>
          </>
        ) : <p>Откройте ссылку из письма. Чтобы запросить новую ссылку, перейдите ко входу.</p>}
        <p className="auth-switch"><Link to="/login">Перейти ко входу</Link></p>
      </form>
    </div>
  );
}
