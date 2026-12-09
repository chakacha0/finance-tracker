import api from "./client";

/* ---------- категории ---------- */

export const fetchCategories = async (signal) => {
  const { data } = await api.get("/categories", { signal });
  return data;
};

export const createCategory = async (payload) => {
  const { data } = await api.post("/categories", payload);
  return data;
};

export const updateCategory = async (id, payload) => {
  const { data } = await api.put(`/categories/${id}`, payload);
  return data;
};

export const deleteCategory = async (id) => {
  await api.delete(`/categories/${id}`);
};

export const addDefaultCategories = async (type) => {
  const { data } = await api.post("/categories/defaults", { type });
  return data;
};
