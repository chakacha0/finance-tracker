import api from "./client";

export async function fetchPiggyBanks(signal) {
  const { data } = await api.get("/piggybanks", { signal });
  return data;
}
