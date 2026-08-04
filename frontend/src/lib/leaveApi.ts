import { api, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";
import type { LeaveBalance, LeaveRequest, LeaveRequestCreatePayload } from "@/types/leave";

const BASE = "/leave-requests";

export function applyForLeave(payload: LeaveRequestCreatePayload) {
  return api<LeaveRequest>(BASE, { method: "POST", body: JSON.stringify(payload) });
}

export function fetchMyLeaveRequests(params: { status?: string; page?: number; size?: number } = {}) {
  return api<Page<LeaveRequest>>(pageUrl(`${BASE}/me`, params));
}

export function fetchLeaveBalance(year?: number) {
  return api<LeaveBalance>(pageUrl(`${BASE}/balance`, year ? { year } : {}));
}

export function fetchLeaveRequests(params: { user_id?: string; status?: string; date_from?: string; date_to?: string; page?: number; size?: number } = {}) {
  return api<Page<LeaveRequest>>(pageUrl(BASE, params));
}

export function approveLeaveRequest(id: string, remarks?: string) {
  return api<LeaveRequest>(`${BASE}/${id}/approve`, { method: "POST", body: JSON.stringify({ remarks: remarks ?? null }) });
}

export function rejectLeaveRequest(id: string, remarks: string) {
  return api<LeaveRequest>(`${BASE}/${id}/reject`, { method: "POST", body: JSON.stringify({ remarks }) });
}

export function cancelLeaveRequest(id: string) {
  return api<LeaveRequest>(`${BASE}/${id}/cancel`, { method: "POST", body: JSON.stringify({}) });
}
