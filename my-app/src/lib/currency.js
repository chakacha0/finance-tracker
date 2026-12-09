import { useCallback } from "react";
import { useAuth } from "../context/AuthContext";

export const CURRENCIES = [
  { code: "BYN", name: "Белорусский рубль", symbol: "BYN" },
  { code: "USD", name: "Доллар США", symbol: "$" },
  { code: "EUR", name: "Евро", symbol: "€" },
  { code: "RUB", name: "Российский рубль", symbol: "₽" },
];
export const DEFAULT_CURRENCY = "BYN";

export const currencySymbol = (code) =>
  CURRENCIES.find((c) => c.code === code)?.symbol ?? code;

export function formatMoney(amount, code = DEFAULT_CURRENCY, { fraction = 2 } = {}) {
  const num = Number(amount) || 0;
  const text = num.toLocaleString("ru-RU", {
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction,
  });
  return `${text} ${currencySymbol(code)}`;
}

export function amountInBase(t, base) {
  if (t.baseAmount != null) return Number(t.baseAmount);
  if (!t.currency || t.currency === base) return Number(t.amount);
  return null; 
}

export function useCurrency() {
  const { user } = useAuth();
  return user?.baseCurrency || DEFAULT_CURRENCY;
}

export function useMoney() {
  const code = useCurrency();
  return useCallback((amount, opts) => formatMoney(amount, code, opts), [code]);
}