import api, { saveTokens, clearTokens } from "./client";

/* ---------- авторизация и профиль ---------- */

export const registerUser = async (email, password) => {
  const { data } = await api.post("/auth/register", { email, password });
  return data;
};

export async function verifyEmail(token, password) {
  const { data } = await api.post("/auth/verify-email", { token, password });
  return data;
}

export async function resendVerification(email, password) {
  const { data } = await api.post("/auth/resend-verification", { email, password });
  return data;
}

export const loginUser = async (email, password) => {
  const { data } = await api.post("/auth/login", { email, password });
  saveTokens(data);
  return data;
};

export const logoutUser = async () => {
  try {
    await api.post("/auth/logout");
  } catch {
    // даже если сервер недоступен, локально всё равно выходим
  } finally {
    clearTokens();
  }
};

export const fetchProfile = async () => {
  const { data } = await api.get("/profile");
  return data;
};

export const updateProfile = async (payload) => {
  const { data } = await api.patch("/profile", payload);
  return data;
};

export const deleteProfile = async () => {
  await api.delete("/profile");
  clearTokens();
};
