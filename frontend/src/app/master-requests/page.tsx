"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { MasterRequestCreateDialog, type MasterRequestDialogConfig } from "@/components/master-requests/MasterRequestCreateDialog";
import {
  CommentsList,
  DuplicateMatchList,
  MasterRequestStatusBadge,
  TimelineList,
  ValuesTable,
  duplicateCount,
  formatShortDate,
  masterTypeLabel,
  requestNumber,
} from "@/components/master-requests/ui";
import { getMyMasterRequest, listMyMasterRequests } from "@/lib/masterRequestsApi";
import type { MasterRequestStatus, MasterRequestType } from "@/types/masterRequest";

const statusOptions: Array<{ value: MasterRequestStatus | ""; label: string }> = [
  { value: "", label: "All statuses" },
  { value: "submitted", label: "Pending" },
  { value: "under_review", label: "Under Review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "merged", label: "Merged" },
  { value: "returned", label: "Returned" },
];

const typeOptions: Array<{ value: MasterRequestType | ""; label: string }> = [
  { value: "", label: "All types" },
  { value: "doctor", label: "Doctor" },
  { value: "retailer", label: "Retailer" },
  { value: "hospital", label: "Hospital / Clinic" },
  { value: "competitor", label: "Competitor" },
  { value: "beat", label: "Beat" },
  { value: "practice_location", label: "Doctor Practice Location" },
];

// Requests creatable directly from this standalone page -- Practice Location always needs a
// doctor context, so it's requested from inside a Doctor Reference / Prescription row instead.
const CREATABLE_TYPES: Array<{ value: MasterRequestType; label: string }> = [
  { value: "retailer", label: "Retailer" },
  { value: "beat", label: "Beat" },
  { value: "hospital", label: "Hospital / Clinic" },
  { value: "doctor", label: "Doctor" },
  { value: "competitor", label: "Competitor" },
];

export default function MyMasterRequestsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<MasterRequestStatus | "">("");
  const [masterType, setMasterType] = useState<MasterRequestType | "">("");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [typePicker, setTypePicker] = useState(false);
  const [dialogConfig, setDialogConfig] = useState<MasterRequestDialogConfig | null>(null);

  const requests = useQuery({
    queryKey: ["my-master-requests-page", page, search, status, masterType],
    queryFn: () => listMyMasterRequests({ page, size: 20, search, status, master_type: masterType }),
  });

  const detail = useQuery({
    queryKey: ["my-master-request-detail", expandedId],
    queryFn: () => getMyMasterRequest(expandedId!),
    enabled: Boolean(expandedId),
  });

  const pages = useMemo(() => (!requests.data ? 1 : Math.max(1, Math.ceil(requests.data.total / requests.data.size))), [requests.data]);
  const items = requests.data?.items ?? [];

  const refresh = () => qc.invalidateQueries({ queryKey: ["my-master-requests-page"] });

  return (
    <AppShell>
      <div className="space-y-5">
        <PageHeader
          title="My Master Requests"
          description="Track everything you have requested -- Doctors, Retailers, Beats, Hospitals and Competitors -- through the Master Request review process."
          meta={<p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Field force</p>}
          actions={
            <Button type="button" onClick={() => setTypePicker(true)}>
              <Plus size={15} /> New Request
            </Button>
          }
        />

        <Card className="rounded-2xl border-slate-200 p-4 shadow-sm">
          <div className="grid gap-3 lg:grid-cols-[1.5fr_220px_220px]">
            <label className="relative">
              <Search size={15} className="absolute left-3 top-3 text-slate-400" />
              <input className="pl-9" placeholder="Search by name" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            </label>
            <select value={status} onChange={(event) => { setStatus(event.target.value as MasterRequestStatus | ""); setPage(1); }}>
              {statusOptions.map((option) => (
                <option key={option.label} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select value={masterType} onChange={(event) => { setMasterType(event.target.value as MasterRequestType | ""); setPage(1); }}>
              {typeOptions.map((option) => (
                <option key={option.label} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </Card>

        <Card className="overflow-hidden rounded-2xl border-slate-200 shadow-sm">
          {requests.isLoading ? (
            <div className="p-4"><LoadingState rows={5} /></div>
          ) : requests.isError ? (
            <div className="p-6"><ErrorState description="Could not load your requests right now." onRetry={() => requests.refetch()} /></div>
          ) : !items.length ? (
            <div className="p-6">
              <EmptyState title="No requests yet" description={'Use "New Request" above, or request a doctor, practice location or competitor directly from a retailer visit.'} />
            </div>
          ) : (
            <>
              <div className="divide-y divide-slate-100">
                {items.map((request) => (
                  <div key={request.id} className="p-4">
                    <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 text-left" onClick={() => setExpandedId(expandedId === request.id ? null : request.id)}>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-black text-brand-900">{request.requested_name}</p>
                          <span className="text-xs font-bold text-slate-500">{masterTypeLabel(request.master_type)}</span>
                          <span className="text-xs text-slate-400">{requestNumber(request.id)}</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {duplicateCount(request)} duplicate matches - Created {formatShortDate(request.created_at)}
                        </p>
                      </div>
                      <MasterRequestStatusBadge status={request.status} />
                    </button>
                    {expandedId === request.id ? (
                      <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
                        {detail.isLoading ? (
                          <div className="skeleton h-24 rounded-xl" />
                        ) : detail.data ? (
                          <>
                            <ValuesTable values={detail.data.values} />
                            {detail.data.duplicate_matches.length ? <DuplicateMatchList matches={detail.data.duplicate_matches} /> : null}
                            <CommentsList comments={detail.data.comments} />
                            <TimelineList request={detail.data} links={detail.data.links} />
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3 p-4">
                <p className="text-sm text-slate-500">
                  Showing {items.length} of {requests.data?.total ?? items.length} requests.
                </p>
                <div className="flex gap-2">
                  <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                    Previous
                  </Button>
                  <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((current) => Math.min(pages, current + 1))}>
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      </div>

      {typePicker ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 py-8 dark:bg-black/60">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-soft dark:border-line dark:bg-surface dark:shadow-none">
            <h3 className="text-lg font-black text-brand-900 dark:text-brand-200">What would you like to request?</h3>
            <div className="mt-4 space-y-2">
              {CREATABLE_TYPES.map((type) => (
                <Button
                  key={type.value}
                  type="button"
                  variant="secondary"
                  className="w-full justify-start"
                  onClick={() => {
                    setTypePicker(false);
                    setDialogConfig({ masterType: type.value, title: `Request New ${type.label}` });
                  }}
                >
                  {type.label}
                </Button>
              ))}
            </div>
            <Button type="button" variant="secondary" className="mt-4 w-full" onClick={() => setTypePicker(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      <MasterRequestCreateDialog
        config={dialogConfig}
        onClose={() => setDialogConfig(null)}
        onSubmitted={() => refresh()}
      />
    </AppShell>
  );
}
