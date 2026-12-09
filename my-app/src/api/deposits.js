import api from "./client";

export async function fetchDeposits(signal) {
  const { data } = await api.get("/deposits", { signal });
  return data;
}

export async function fetchDeposit(id, signal) {
  const { data } = await api.get(`/deposits/${id}`, { signal });
  return data;
}

export async function createDeposit(payload) {
  const { data } = await api.post("/deposits", payload);
  return data;
}

export async function updateDeposit(id, payload) {
  const { data } = await api.patch(`/deposits/${id}`, payload);
  return data;
}

export async function moveDepositFunds(id, payload) {
  const { data } = await api.post(`/deposits/${id}/operations`, payload);
  return data;
}

export function deleteDeposit(id) {
  return api.delete(`/deposits/${id}`);
}
