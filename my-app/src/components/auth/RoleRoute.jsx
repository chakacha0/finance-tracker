import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

// Страницы обычного пользователя: админа отправляем в его раздел
export function UserOnly() {
  const { user } = useAuth();
  if (user?.role === "admin") return <Navigate to="/admin/users" replace />;
  return <Outlet />;
}

// Страницы администратора: обычного пользователя отправляем на главную
// (настоящая защита стоит на сервере, это только удобство интерфейса)
export function AdminOnly() {
  const { user } = useAuth();
  if (user?.role !== "admin") return <Navigate to="/" replace />;
  return <Outlet />;
}