import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import RequireAuth from "./components/auth/RequireAuth";
import { UserOnly, AdminOnly } from "./components/auth/RoleRoute";
import AuthPage from "./components/auth/AuthPage";
import VerifyEmailPage from "./components/auth/VerifyEmailPage";
import ProfilePage from "./components/auth/ProfilePage";
import TransactionList from "./components/layout/TransactionList";
import CategoriesPage from "./components/pages/CategoriesPage";
import AccountsPage from "./components/pages/AccountsPage";
import PiggyPage from "./components/pages/PiggyPage";
import CreditsPage from "./components/pages/CreditsPage";
import DepositsPage from "./components/pages/DepositsPage";
import AnalyticsPage from "./components/pages/AnalyticsPage";
import ReportsPage from "./components/pages/ReportsPage";
import AdminUsers from "./components/admin/AdminUsers";
import AdminStats from "./components/admin/AdminStats";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<AuthPage key="login" mode="login" />} />
          <Route path="/register" element={<AuthPage key="register" mode="register" />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />

          {/* всё, что внутри, доступно только после входа и показывается в каркасе с меню */}
          <Route element={<RequireAuth />}>
            {/* обычный пользователь */}
            <Route element={<UserOnly />}>
              <Route path="/" element={<TransactionList />} />
              <Route path="/accounts" element={<AccountsPage />} />
              <Route path="/categories" element={<CategoriesPage />} />
              <Route path="/piggy" element={<PiggyPage />} />
              <Route path="/credits" element={<CreditsPage />} />
              <Route path="/deposits" element={<DepositsPage />} />
              <Route path="/analytics/:section?" element={<AnalyticsPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/profile" element={<ProfilePage />} />
            </Route>

            {/* администратор */}
            <Route element={<AdminOnly />}>
              <Route path="/admin" element={<Navigate to="/admin/users" replace />} />
              <Route path="/admin/users" element={<AdminUsers />} />
              <Route path="/admin/stats" element={<AdminStats />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
