"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MasterRequestStatusBadge } from "@/components/master-requests/ui";
import type { MasterRequestSummary } from "@/types/masterRequest";

/** Compact "your requests" list shown next to a picker, so a request created from inside a
 * visit stays visible (Pending / Approved / Rejected) without needing a separate page. */
export function MyRequestsList({
  items,
  isFetching,
  onRefresh,
  onUseApproved,
  emptyLabel,
}: {
  items: MasterRequestSummary[];
  isFetching: boolean;
  onRefresh: () => void;
  onUseApproved?: (requestId: string, masterId: string, displayName: string) => void;
  emptyLabel?: string;
}) {
  if (!items.length) {
    return emptyLabel ? <p className="text-xs text-slate-400">{emptyLabel}</p> : null;
  }
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">Your requests</p>
        <Button type="button" variant="secondary" onClick={onRefresh} disabled={isFetching}>
          <RefreshCw size={13} className={isFetching ? "animate-spin" : undefined} /> Refresh
        </Button>
      </div>
      <div className="space-y-2">
        {items.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-700">{item.requested_name}</span>
              <MasterRequestStatusBadge status={item.status} />
            </div>
            {item.status === "approved" && item.created_master_id && onUseApproved ? (
              <Button type="button" variant="secondary" onClick={() => onUseApproved(item.id, item.created_master_id!, item.requested_name)}>
                Use this
              </Button>
            ) : item.status === "rejected" ? (
              <span className="text-xs font-semibold text-rose-600">Rejected -- create a new request if still needed</span>
            ) : (
              <span className="text-xs text-slate-400">Awaiting admin review</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
