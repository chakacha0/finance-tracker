import { useState } from "react";

export default function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");

  const toggle = () => {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    setDark(!dark);
    try {
      localStorage.setItem("monetka-theme", theme);
    } catch {
      // The selected theme remains active until the page is reloaded.
    }
  };

  const label = dark ? "Включить светлую тему" : "Включить тёмную тему";

  return (
    <button className="theme-toggle" type="button" aria-label={label} title={label} onClick={toggle}>
      <img src={dark ? "/logo-mark.svg" : "/logo-mark-dark.svg"} alt="" width="32" height="32" />
    </button>
  );
}
