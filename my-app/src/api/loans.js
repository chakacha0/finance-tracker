import api from "./client";

export const fetchLoans = async (signal) => {
  const { data } = await api.get("/loans", { signal });
  return data; // { loans, summary }
};

export const fetchLoan = async (id) => {
  const { data } = await api.get(`/loans/${id}`);
  return data; // { loan, schedule, payments }
};

export const calcLoan = async (payload, signal) => {
  const { data } = await api.post("/loans/calc", payload, { signal });
  return data;
};

export const createLoan = async (payload) => {
  const { data } = await api.post("/loans", payload);
  return data;
};

export const payLoan = async (id, accountId) => {
  const { data } = await api.post(`/loans/${id}/pay`, { accountId });
  return data;
};

export const extraPayLoan = async (id, amount, mode, accountId) => {
  const { data } = await api.post(`/loans/${id}/extra`, { amount, mode, accountId });
  return data;
};

export const simulateLoan = async (id, payload, signal) => {
  const { data } = await api.post(`/loans/${id}/simulate`, payload, { signal });
  return data;
};

export const deleteLoan = async (id) => {
  await api.delete(`/loans/${id}`);
};
