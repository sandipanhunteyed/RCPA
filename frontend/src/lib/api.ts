import type { MasterImportMetadata, MasterImportResult, Page } from "@/types/master";

const API_URL =
  typeof window !== "undefined"
    ? "/api"
    : (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000/api");

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function getToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("access_token");
}

function computeAutoDeviceId(): string {
  const win = window as unknown as { __DEVICE_IMEI__?: string; Android?: { getImei?: () => string } };
  const nativeImei = win.Android?.getImei?.() || win.__DEVICE_IMEI__;
  if (nativeImei && nativeImei.trim()) return nativeImei.trim();

  const raw = [
    navigator.userAgent,
    navigator.platform,
    navigator.language,
    String(navigator.hardwareConcurrency ?? ""),
    `${screen.width}x${screen.height}x${screen.colorDepth}`,
    Intl.DateTimeFormat().resolvedOptions().timeZone ?? "",
  ].join("|");
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
  return `DEV-${hex}-${String(screen.width)}${String(screen.height)}`;
}

export function getDeviceImei(): string | null {
  if (typeof window === "undefined") return null;
  let imei = localStorage.getItem("device_imei");
  if (!imei) {
    imei = computeAutoDeviceId();
    localStorage.setItem("device_imei", imei);
  }
  return imei;
}

async function refreshAccessToken() {
  const refreshToken = localStorage.getItem("refresh_token");
  if (!refreshToken) return false;
  const response = await fetch(`${API_URL}/auth/refresh`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: refreshToken }) });
  if (!response.ok) return false;
  const tokens = await response.json();
  localStorage.setItem("access_token", tokens.access_token);
  localStorage.setItem("refresh_token", tokens.refresh_token);
  return true;
}

async function request(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const imei = getDeviceImei();
  if (imei) headers.set("X-Device-IMEI", imei);
  return fetch(`${API_URL}${path}`, { ...init, headers });
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response = await request(path, init);
  if (response.status === 401 && !path.startsWith("/auth/refresh") && !path.startsWith("/auth/login")) {
    const refreshed = await refreshAccessToken();
    if (refreshed) response = await request(path, init);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: response.statusText }));
    const msg =
      typeof body?.detail === "string" && body.detail.trim()
        ? body.detail
        : Array.isArray(body?.detail)
          ? body.detail.map((d: { msg?: string }) => d?.msg || JSON.stringify(d)).join(", ")
          : `Request failed (HTTP ${response.status})`;
    throw new ApiError(response.status, msg);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function pageUrl(path: string, params: Record<string, string | number | boolean | undefined | null> = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  });
  return `${path}${query.size ? `?${query}` : ""}`;
}

export async function downloadBinary(path: string, filename?: string, filters?: Record<string, string | undefined>) {
  const token = getToken();
  const query = filters ? new URLSearchParams(filters as Record<string, string>) : null;
  const response = await fetch(`${API_URL}${path}${query && query.size ? `?${query}` : ""}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new ApiError(response.status, response.statusText || "Download failed");
  const blob = await response.blob();
  const header = response.headers.get("content-disposition") ?? "";
  const matched = /filename=([^;]+)/i.exec(header);
  const resolvedName = filename ?? matched?.[1]?.replace(/^"|"$/g, "") ?? "download.bin";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = resolvedName;
  link.click();
  URL.revokeObjectURL(url);
}

export async function downloadExport(format: "csv" | "xlsx", filters: Record<string, string | undefined> = {}) {
  const query = new URLSearchParams(filters as Record<string, string>);
  return downloadBinary(`/exports/survey-entries.${format}?${query}`, `survey-entries.${format}`);
}

export async function downloadSurveyEntriesAdminExport(format: "csv" | "xlsx", filters: Record<string, string | undefined> = {}) {
  const query = new URLSearchParams(filters as Record<string, string>);
  return downloadBinary(`/exports/survey-entries-admin.${format}?${query}`, `survey-entries-admin.${format}`);
}

export async function downloadSurveyWorkbookSample() {
  return downloadBinary("/exports/survey-entries.sample.xlsx", "rcpa-import-sample.xlsx");
}

export async function uploadSurveyWorkbook(file: File) {
  const formData = new FormData();
  formData.append("file", file);
  return api<{
    products_processed?: number;
    total_rows_processed?: number;
    rows_imported?: number;
    rows_skipped?: number;
    created?: number;
    updated?: number;
    skipped?: number;
    failed?: number;
    errors: { sheet?: string | null; row?: number | null; field?: string | null; error: string }[];
  }>("/exports/survey-entries.import.xlsx", { method: "POST", body: formData });
}

export async function downloadSurveyWorkbookExport(filters: Record<string, string | undefined> = {}) {
  const query = new URLSearchParams(filters as Record<string, string>);
  return downloadBinary(`/exports/survey-entries.xlsx?${query}`, "rcpa-survey-entries.xlsx");
}

export async function downloadMasterFile(master: string, kind: "sample" | "export" | "export_xlsx") {
  const suffix = kind === "sample" ? "sample.csv" : kind === "export_xlsx" ? "export.xlsx" : "export.csv";
  return downloadBinary(`/${master}/${suffix}`);
}

export async function fetchMasterImportMetadata(master: string) {
  return api<MasterImportMetadata>(`/${master}/import-metadata`);
}

export async function uploadMasterImport(master: string, stage: "preview" | "commit", file: File, previewToken?: string) {
  const formData = new FormData();
  formData.append("file", file);
  if (previewToken) formData.append("preview_token", previewToken);
  return api<MasterImportResult>(`/${master}/bulk-import/${stage}`, { method: "POST", body: formData });
}

export type { Page };

export async function downloadReminderExport(filters: Record<string, string | undefined> = {}) {
  const query = new URLSearchParams(filters as Record<string, string>);
  return downloadBinary(`/reminders/export.csv?${query}`, "reminders.csv");
}
