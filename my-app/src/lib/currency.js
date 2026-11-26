import { useCallback } from "react";
import { useAuth } from "../context/AuthContext";

// Тот же список, что и на бэкенде (utils/currencies.js)
export const CURRENCIES = [
  { code: "BYN", name: "Белорусский рубль", symbol: "BYN" },
  { code: "USD", name: "Доллар США", symbol: "$" },
  { code: "EUR", name: "Евро", symbol: "€" },
  { code: "RUB", name: "Российский рубль", symbol: "₽" },
];
export const DEFAULT_CURRENCY = "BYN";

export const currencySymbol = (code) =>
  CURRENCIES.find((c) => c.code === code)?.symbol ?? code;

// 1234.5 -> "1 234,50 BYN" / "1 234,50 $"
export function formatMoney(amount, code = DEFAULT_CURRENCY, { fraction = 2 } = {}) {
  const num = Number(amount) || 0;
  const text = num.toLocaleString("ru-RU", {
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction,
  });
  return `${text} ${currencySymbol(code)}`;
}

// Сумма операции в основной валюте: baseAmount приходит с сервера (по курсу на дату операции).
// null — курс получить не удалось, такую операцию в итогах учитывать нельзя.
export function amountInBase(t, base) {
  if (t.baseAmount != null) return Number(t.baseAmount);
  if (!t.currency || t.currency === base) return Number(t.amount);
  return null; // например, только что добавленная операция в чужой валюте, пока нет ответа сервера
}

// Основная валюта текущего пользователя
export function useCurrency() {
  const { user } = useAuth();
  return user?.baseCurrency || DEFAULT_CURRENCY;
}

// Функция форматирования суммы в валюте пользователя: const fmt = useMoney(); fmt(12.5)
export function useMoney() {
  const code = useCurrency();
  return useCallback((amount, opts) => formatMoney(amount, code, opts), [code]);
}