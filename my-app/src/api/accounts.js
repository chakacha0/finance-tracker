import api from "./client";

export const fetchAccounts = async (signal) => {
  const { data } = await api.get("/accounts", { signal });
  return data;
};

export const fetchAccountsSummary = async (signal) => {
  const { data } = await api.get("/accounts/summary", { signal });
  return data; // { baseCurrency, total, incomplete, accounts }
};

export const createAccount = async (payload) => {
  const { data } = await api.post("/accounts", payload);
  return data;
};

export const updateAccount = async (id, payload) => {
  const { data } = await api.put(`/accounts/${id}`, payload);
  return data;
};

export const adjustAccount = async (id, balance) => {
  const { data } = await api.post(`/accounts/${id}/adjust`, { balance });
  return data;
};

export const deleteAccount = async (id) => {
  await api.delete(`/accounts/${id}`);
};
