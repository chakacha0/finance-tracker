import api from "./client";

export const fetchTransfers = async () => {
  const { data } = await api.get("/transfers");
  return data;
};

export const createTransfer = async (payload) => {
  const { data } = await api.post("/transfers", payload);
  return data;
};

export const deleteTransfer = async (id) => {
  await api.delete(`/transfers/${id}`);
};

// Подсказка суммы зачисления по курсу НБ РБ
export const convertAmount = async ({ amount, from, to, date }, signal) => {
  const { data } = await api.get("/rates/convert", {
    params: { amount, from, to, date },
    signal,
  });
  return data.result;
};