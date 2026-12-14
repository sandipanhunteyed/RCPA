import { api, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";
import type {
  AuditLogItem,
  RetailerVisitCompetitor,
  RetailerVisitCreatePayload,
  RetailerVisitDetail,
  RetailerVisitDoctorReference,
  RetailerVisitFilters,
  RetailerVisitListItem,
  RetailerVisitPrescription,
  RetailerVisitProduct,
  RetailerVisitUpdatePayload,
  VisitCheckInPayload,
  VisitCheckOutPayload,
} from "@/types/retailerVisit";

const BASE = "/retailer-visits";

export function fetchRetailerVisits(filters: RetailerVisitFilters) {
  return api<Page<RetailerVisitListItem>>(pageUrl(BASE, filters as Record<string, string | number | boolean | undefined>));
}

export function fetchRetailerVisit(id: string) {
  return api<RetailerVisitDetail>(`${BASE}/${id}`);
}

export function createRetailerVisit(payload: RetailerVisitCreatePayload) {
  return api<RetailerVisitDetail>(BASE, { method: "POST", body: JSON.stringify(payload) });
}

export function updateRetailerVisit(id: string, payload: RetailerVisitUpdatePayload) {
  return api<RetailerVisitDetail>(`${BASE}/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function checkInVisit(id: string, payload: VisitCheckInPayload) {
  return api<RetailerVisitDetail>(`${BASE}/${id}/check-in`, { method: "POST", body: JSON.stringify(payload) });
}

export function checkOutVisit(id: string, payload: VisitCheckOutPayload) {
  return api<RetailerVisitDetail>(`${BASE}/${id}/check-out`, { method: "POST", body: JSON.stringify(payload) });
}

export function startVisit(id: string) {
  return api<RetailerVisitDetail>(`${BASE}/${id}/start`, { method: "POST" });
}

export function submitVisit(id: string) {
  return api<RetailerVisitDetail>(`${BASE}/${id}/submit`, { method: "POST" });
}

export function cancelVisit(id: string, reason: string) {
  return api<RetailerVisitDetail>(`${BASE}/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) });
}

export function fetchVisitAudit(id: string) {
  return api<Page<AuditLogItem>>(`${BASE}/${id}/audit`);
}

export function reopenRetailerVisit(id: string) {
  return api<RetailerVisitDetail>(`${BASE}/${id}/reopen`, { method: "POST" });
}

export function deleteRetailerVisit(id: string) {
  return api<{ deleted: boolean }>(`${BASE}/${id}`, { method: "DELETE" });
}

// ---------------------------------------------------------------------------
// Child rows -- one generic factory instead of four hand-copied fetch blocks.
// ---------------------------------------------------------------------------

function childResource<TRow>(segment: string) {
  return {
    create: (visitId: string, payload: Record<string, unknown>) => api<TRow>(`${BASE}/${visitId}/${segment}`, { method: "POST", body: JSON.stringify(payload) }),
    update: (visitId: string, rowId: string, payload: Record<string, unknown>) => api<TRow>(`${BASE}/${visitId}/${segment}/${rowId}`, { method: "PATCH", body: JSON.stringify(payload) }),
    remove: (visitId: string, rowId: string) => api<{ ok: boolean }>(`${BASE}/${visitId}/${segment}/${rowId}`, { method: "DELETE" }),
  };
}

export const productRowApi = childResource<RetailerVisitProduct>("products");
export const competitorRowApi = childResource<RetailerVisitCompetitor>("competitors");
export const doctorReferenceRowApi = childResource<RetailerVisitDoctorReference>("doctor-references");
export const prescriptionRowApi = childResource<RetailerVisitPrescription>("prescriptions");
