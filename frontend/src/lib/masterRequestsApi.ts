import { api, pageUrl } from "@/lib/api";
import type {
  MasterReferenceValue,
  MasterRequestActionResult,
  MasterRequestDetail,
  MasterRequestDuplicateCheckResult,
  MasterRequestPage,
  MasterRequestStatus,
  MasterRequestSummary,
  MasterRequestType,
  MasterRequestValuesByType,
} from "@/types/masterRequest";

export function buildMasterRequestValuesMap(request: MasterRequestDetail): Record<string, unknown> {
  return Object.fromEntries(
    request.values.map((item) => [
      item.field_key,
      item.value_json !== undefined && item.value_json !== null ? item.value_json : item.value_text ?? null,
    ]),
  );
}

export function buildPendingMasterReference(
  request: Pick<MasterRequestSummary, "id" | "master_type" | "requested_name">,
): MasterReferenceValue {
  return {
    source: "master_request",
    master_type: request.master_type,
    official_master_id: null,
    request_id: request.id,
    display_value: request.requested_name,
  };
}

export function buildOfficialMasterReference(masterType: MasterRequestType, masterId: string, displayValue: string, requestId?: string | null): MasterReferenceValue {
  return {
    source: "official_master",
    master_type: masterType,
    official_master_id: masterId,
    request_id: requestId ?? null,
    display_value: displayValue,
  };
}

export async function listMyMasterRequests(filters: {
  page?: number;
  size?: number;
  search?: string;
  status?: MasterRequestStatus | "";
  master_type?: MasterRequestType | "";
}) {
  return api<MasterRequestPage>(
    pageUrl("/master-requests/my", {
      page: filters.page ?? 1,
      size: filters.size ?? 50,
      search: filters.search || undefined,
      status: filters.status || undefined,
      master_type: filters.master_type || undefined,
    }),
  );
}

export async function duplicateCheckMasterRequest<T extends MasterRequestType>(
  masterType: T,
  values: MasterRequestValuesByType[T],
  requestId?: string,
) {
  return api<MasterRequestDuplicateCheckResult>("/master-requests/duplicate-check", {
    method: "POST",
    body: JSON.stringify({
      master_type: masterType,
      values,
      request_id: requestId ?? null,
    }),
  });
}

export async function createMasterRequest<T extends MasterRequestType>(
  masterType: T,
  values: MasterRequestValuesByType[T],
  description?: string,
) {
  return api<MasterRequestDetail>("/master-requests", {
    method: "POST",
    body: JSON.stringify({
      master_type: masterType,
      description: description ?? null,
      values,
    }),
  });
}

export async function submitMasterRequest(requestId: string) {
  return api<MasterRequestActionResult>(`/master-requests/${requestId}/submit`, {
    method: "POST",
  });
}

export async function cancelMasterRequest(requestId: string) {
  return api<MasterRequestActionResult>(`/master-requests/${requestId}/cancel`, {
    method: "POST",
  });
}

export async function getMyMasterRequest(requestId: string) {
  return api<MasterRequestDetail>(`/master-requests/${requestId}`);
}

export async function listAdminMasterRequests(filters: {
  page?: number;
  size?: number;
  search?: string;
  status?: MasterRequestStatus | "";
  master_type?: MasterRequestType | "";
}) {
  return api<MasterRequestPage>(
    pageUrl("/admin/master-requests", {
      page: filters.page ?? 1,
      size: filters.size ?? 25,
      search: filters.search || undefined,
      status: filters.status || undefined,
      master_type: filters.master_type || undefined,
    }),
  );
}

export async function getAdminMasterRequest(requestId: string) {
  return api<MasterRequestDetail>(`/admin/master-requests/${requestId}`);
}

export async function startReviewMasterRequest(requestId: string, reviewerUserId?: string | null, comment?: string) {
  return api<MasterRequestActionResult>(`/admin/master-requests/${requestId}/start-review`, {
    method: "POST",
    body: JSON.stringify({
      reviewer_user_id: reviewerUserId ?? null,
      comment: comment ?? null,
    }),
  });
}

export async function returnMasterRequest(requestId: string, reason: string) {
  return api<MasterRequestActionResult>(`/admin/master-requests/${requestId}/return`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function approveMasterRequest(requestId: string) {
  return api<MasterRequestActionResult>(`/admin/master-requests/${requestId}/approve`, {
    method: "POST",
  });
}

export async function rejectMasterRequest(requestId: string, reason: string) {
  return api<MasterRequestActionResult>(`/admin/master-requests/${requestId}/reject`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function mergeMasterRequest(requestId: string, existingMasterId: string, comment?: string) {
  return api<MasterRequestActionResult>(`/admin/master-requests/${requestId}/merge`, {
    method: "POST",
    body: JSON.stringify({
      existing_master_id: existingMasterId,
      comment: comment ?? null,
    }),
  });
}
