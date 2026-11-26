import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import AppLayout from "../layout/AppLayout";
import "../../style/Auth.css";

// Оборачивает страницы, доступные только после входа: каркас с меню + страница
export default function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="auth-loading">Загрузка…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;

  return <AppLayout />;
}