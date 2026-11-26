import { useEffect, useState } from "react";

export const fmtDate = (s) =>
  s ? new Date(s).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "—";

export const TYPE_LABEL = { annuity: "Аннуитетный", diff: "Дифференцированный" };

// Текст и цвет плашки напоминания
export function reminderInfo(loan) {
  const { state, days } = loan.reminder;
  switch (state) {
    case "overdue":
      return { cls: "over", text: `Просрочено на ${days} дн.` };
    case "due":
      return {
        cls: "due",
        text: days > 0 ? `Пора платить, льготных дней: ${days}` : "Сегодня последний день для платежа",
      };
    case "soon":
      return { cls: "soon", text: `Платёж через ${days} дн.` };
    case "closed":
      return { cls: "closed", text: "Погашен" };
    default:
      return { cls: "ok", text: `Следующий платёж ${fmtDate(loan.nextDueDate)}` };
  }
}

export function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}