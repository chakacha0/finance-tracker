import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { resendVerification } from "../../api/auth";
import ThemeToggle from "../layout/ThemeToggle";
import "../../style/Auth.css";

// mode: "login" | "register"
export default function AuthPage({ mode }) {
  const isRegister = mode === "register";
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || "/";

  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [error, setError] = useState("");
  const [details, setDetails] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [canResend, setCanResend] = useState(false);

  if (user) return <Navigate to={from} replace />;

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setDetails([]);
    setNotice("");
    setCanResend(false);

    if (isRegister && password !== password2) {
      setError("Пароли не совпадают");
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        const account = await register(email.trim(), password);
        setPassword("");
        setPassword2("");
        navigate("/login", { replace: true, state: {
          email: account.email,
          notice: account.verificationEmailSent
            ? "Проверьте почту и подтвердите адрес по ссылке из письма."
            : "Аккаунт создан, но письмо не отправлено. Введите пароль, чтобы запросить письмо повторно.",
        } });
        return;
      }
      await login(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message);
      setCanResend(Boolean(err.details?.emailUnverified));
      if (Array.isArray(err.details)) setDetails(err.details);
    } finally {
      setSubmitting(false);
    }
  };

  async function resend() {
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const { message } = await resendVerification(email.trim(), password);
      setNotice(message);
      setCanResend(false);
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <ThemeToggle />
      <div className="auth-brand">
        <span className="auth-coin">М</span>
        <span className="auth-brand-title">Моя монетка</span>
      </div>

      <form className="auth-card" onSubmit={onSubmit}>
        <h1>{isRegister ? "Регистрация" : "Вход"}</h1>
        {(notice || location.state?.notice) && <p role="status">{notice || location.state.notice}</p>}

        {error && (
          <div className="auth-error" role="alert">
            {error}
            {details.length > 0 && (
              <ul>
                {details.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <label>
          Email
          <input
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </label>

        <label>
          Пароль
          <input
            type="password"
            placeholder="Ваш пароль"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isRegister ? "new-password" : "current-password"}
            required
          />
        </label>

        {isRegister && (
          <label>
            Повторите пароль
            <input
              type="password"
              placeholder="Ещё раз пароль"
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
        )}

        <button type="submit" disabled={submitting}>
          {submitting ? "Подождите…" : isRegister ? "Создать аккаунт" : "Войти"}
        </button>
        {!isRegister && canResend && (
          <button type="button" disabled={submitting || !email || !password} onClick={resend}>Отправить письмо повторно</button>
        )}

        <p className="auth-switch">
          {isRegister ? "Уже есть аккаунт?" : "Нет аккаунта?"}{" "}
          <Link to={isRegister ? "/login" : "/register"}>
            {isRegister ? "Войти" : "Зарегистрироваться"}
          </Link>
        </p>
      </form>
    </div>
  );
}
