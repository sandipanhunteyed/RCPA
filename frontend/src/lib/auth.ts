import { api, getToken } from "./api";
import type { TokenResponse, UserMe } from "@/types/auth";

export async function login(email: string, password: string) {
  const tokens = await api<TokenResponse>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  localStorage.setItem("access_token", tokens.access_token);
  localStorage.setItem("refresh_token", tokens.refresh_token);
  return tokens;
}

export async function me() {
  return api<UserMe>("/auth/me");
}

export async function logout() {
  const refreshToken = localStorage.getItem("refresh_token");
  try {
    if (getToken()) await api("/auth/logout", { method: "POST", body: JSON.stringify({ refresh_token: refreshToken }) });
  } catch {
    // Local logout must still succeed if the session is already expired.
  }
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
  location.href = "/login";
}

export async function logoutAllDevices() {
  await api("/auth/logout-all", { method: "POST" });
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
  location.href = "/login";
}