"use client";

import { useQuery } from "@tanstack/react-query";
import { listMyMasterRequests } from "@/lib/masterRequestsApi";
import type { MasterRequestSummary, MasterRequestType } from "@/types/masterRequest";

/** Statuses that mean "a decision is still pending" -- these are the ones worth surfacing
 * next to a picker so the requester can see what they already asked for. */
const PENDING_STATUSES = new Set(["draft", "submitted", "under_review", "returned"]);

export function isPendingMasterRequestStatus(status: MasterRequestSummary["status"]) {
  return PENDING_STATUSES.has(status);
}

/** Surfaces the current user's own recent requests for a given master type, reusing the
 * existing "my requests" endpoint (already scoped to the requester) rather than inventing a
 * visit-specific query. Callers show these alongside official masters, distinguishing
 * Pending / Approved / Rejected so nothing submitted from inside a visit silently disappears. */
export function useMyMasterRequests(masterType: MasterRequestType, enabled = true) {
  const query = useQuery({
    queryKey: ["my-master-requests", masterType],
    queryFn: () => listMyMasterRequests({ master_type: masterType, size: 20 }),
    enabled,
  });
  const items: MasterRequestSummary[] = query.data?.items ?? [];
  return { ...query, items };
}
