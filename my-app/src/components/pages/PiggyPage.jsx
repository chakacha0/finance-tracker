import PiggyBank from "../layout/PiggyBank";
import "../../style/Auth.css";

// Страница «Копилки» (обёртка .profile-page убирает собственный фон и отступы копилки)
export default function PiggyPage() {
  return (
    <div className="profile-page">
      <PiggyBank />
    </div>
  );
}