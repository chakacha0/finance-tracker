import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import MobileMenu from "./MobileMenu";
import ThemeToggle from "./ThemeToggle";
import "../../style/Layout.css";

const USER_NAV = [
  { to: "/", label: "Операции", end: true },
  { to: "/analytics", label: "Аналитика" },
  { to: "/reports", label: "Отчётность" },
  { to: "/accounts", label: "Счета" },
  { to: "/categories", label: "Категории" },
  { to: "/piggy", label: "Копилки" },
  { to: "/credits", label: "Кредиты" },
  { to: "/deposits", label: "Вклады" },
];

const ADMIN_NAV = [
  { to: "/admin/users", label: "Пользователи" },
  { to: "/admin/stats", label: "Статистика" },
];

// Общий каркас: слева боковое меню (разное у пользователя и админа),
// сверху справа личная информация и выход, в центре страница.
export default function AppLayout() {
  const { user, logout } = useAuth();
  if (!user) return null;

  const isAdmin = user.role === "admin";
  const nav = isAdmin ? ADMIN_NAV : USER_NAV;
  const home = nav[0].to;

  const chip = (
    <>
      <span className="app-avatar">{user.email.charAt(0).toUpperCase()}</span>
      <span className="app-user-email">{user.email}</span>
    </>
  );

  return (
    <div className="app-shell">
      <aside className="app-side">
        <Link to={home} className="app-brand">
          <img src="/logo-mark.svg" alt="" />
          <span>Моя монетка</span>
        </Link>
        {isAdmin && <div className="app-role">Администратор</div>}

        <nav className="app-nav">
          {nav.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.end}>
              {i.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="app-body">
        <header className="app-top">
          <Link to={home} className="app-mobile-brand">Моя монетка</Link>
          <ThemeToggle />
          {isAdmin ? (
            <div className="app-user">{chip}</div>
          ) : (
            <NavLink to="/profile" className="app-user" title="Личная информация">
              {chip}
            </NavLink>
          )}
          <button className="app-logout" onClick={logout}>
            Выйти
          </button>
        </header>

        <main className="app-main">
          <Outlet />
        </main>
      </div>
      <MobileMenu nav={nav} user={user} logout={logout} />
    </div>
  );
}
