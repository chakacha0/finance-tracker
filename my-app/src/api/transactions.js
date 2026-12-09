import api from "./client";

/* ---------- транзакции ---------- */

const normalize = (t) => ({
  ...t,
  amount: Number(t.amount),
  description: t.description ?? "",
  category: t.category ?? "",
  date: typeof t.date === "string" ? t.date.slice(0, 10) : "",
});

const unwrapOne = (data) => normalize(data?.transaction ?? data);

export const fetchTransactions = async ({ search = "", signal } = {}) => {
  const query = search.trim();
  const { data } = await api.get("/transactions", {
    params: query ? { search: query } : {},
    signal,
  });
  const list = Array.isArray(data) ? data : (data.transactions ?? data.rows);
  if (!Array.isArray(list)) {
    throw new Error("Сервер вернул неожиданный ответ. Проверьте адрес API.");
  }
  return list.map(normalize);
};

export const addTransaction = async (transaction) => {
  const { data } = await api.post("/transactions", transaction);
  return unwrapOne(data);
};

export const updateTransaction = async (id, updated) => {
  const { data } = await api.put(`/transactions/${id}`, updated);
  return unwrapOne(data);
};

export const deleteTransaction = async (id) => {
  await api.delete(`/transactions/${id}`);
};
