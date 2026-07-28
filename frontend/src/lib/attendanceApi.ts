import { api, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";
import type { AttendanceMarkPayload, AttendanceRecord, AttendancePunchPayload, AttendanceSummary } from "@/types/attendance";

const BASE = "/attendance";

export function punchIn(payload: AttendancePunchPayload) {
  return api<AttendanceRecord>(`${BASE}/punch-in`, { method: "POST", body: JSON.stringify(payload) });
}

export function punchOut(payload: AttendancePunchPayload) {
  return api<AttendanceRecord>(`${BASE}/punch-out`, { method: "POST", body: JSON.stringify(payload) });
}

export function fetchMyAttendance(params: { date_from?: string; date_to?: string; page?: number; size?: number } = {}) {
  return api<Page<AttendanceRecord>>(pageUrl(`${BASE}/me`, params));
}

export function fetchAttendance(params: { user_id?: string; territory_id?: string; status?: string; date_from?: string; date_to?: string; page?: number; size?: number } = {}) {
  return api<Page<AttendanceRecord>>(pageUrl(BASE, params));
}

export function fetchAttendanceSummary(date: string) {
  return api<AttendanceSummary>(pageUrl(`${BASE}/summary`, { date }));
}

export function markAttendance(payload: AttendanceMarkPayload) {
  return api<AttendanceRecord>(`${BASE}/mark`, { method: "POST", body: JSON.stringify(payload) });
}
