import api from "./client";

/* ---------- администратор ---------- */

export const fetchAdminUsers = async () => {
  const { data } = await api.get("/admin/users");
  return data;
};

export const deleteAdminUser = async (id) => {
  await api.delete(`/admin/users/${id}`);
};

export const fetchAdminStats = async () => {
  const { data } = await api.get("/admin/stats");
  return data;
};
