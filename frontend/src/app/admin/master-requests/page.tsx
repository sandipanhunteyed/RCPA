
"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { api, pageUrl } from "@/lib/api";
import { me } from "@/lib/auth";
import { getAdminMasterRequest, listAdminMasterRequests, approveMasterRequest, mergeMasterRequest, rejectMasterRequest, returnMasterRequest, startReviewMasterRequest } from "@/lib/masterRequestsApi";
import { hasPermission } from "@/lib/permissions";
import { useAuthStore } from "@/stores/authStore";
import { duplicateCount, formatShortDate, MasterRequestStatusBadge, masterTypeLabel, requestNumber, ValuesTable } from "@/components/master-requests/ui";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import type { MasterRecord, Page } from "@/types/master";
import type { MasterRequestDetail, MasterRequestStatus, MasterRequestSummary, MasterRequestType } from "@/types/masterRequest";

const statusOptions: Array<{ value: MasterRequestStatus | ""; label: string }> = [
  { value: "", label: "All statuses" },
  { value: "submitted", label: "Pending" },
  { value: "under_review", label: "Under Review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "merged", label: "Merged" },
  { value: "returned", label: "Returned" },
  { value: "cancelled", label: "Cancelled" },
  { value: "draft", label: "Draft" },
];

const typeOptions: Array<{ value: MasterRequestType | ""; label: string }> = [
  { value: "", label: "All types" },
  { value: "doctor", label: "Doctor" },
  { value: "retailer", label: "Retailer" },
  { value: "hospital", label: "Hospital / Clinic" },
  { value: "competitor", label: "Competitor" },
  { value: "territory", label: "Territory" },
  { value: "beat", label: "Beat" },
  { value: "practice_location", label: "Doctor Practice Location" },
  { value: "retailer_location_update", label: "Retailer Location Update" },
];

const mergeSearchEndpoints: Partial<Record<MasterRequestType, string>> = {
  doctor: "/doctors",
  retailer: "/retailers",
  hospital: "/hospitals",
  competitor: "/competitors",
  territory: "/territories",
  beat: "/beats",
  practice_location: "/doctor-practice-locations",
};

type ModalState = { type: "approve" | "reject" | "merge" | "start_review" | "return"; requestId: string } | null;
function formatMasterLabel(type: MasterRequestType, item: MasterRecord) {
  switch (type) {
    case "doctor": return [item.name, item.doctor_code, item.phone].filter(Boolean).join(" - ");
    case "retailer": return [item.name, item.retailer_code, item.phone].filter(Boolean).join(" - ");
    case "hospital": return [item.name, item.hospital_code, item.city].filter(Boolean).join(" - ");
    case "competitor": return [item.name, item.product_name || item.product, item.brand].filter(Boolean).join(" - ");
    case "territory": return [item.name, item.area, item.city, item.pincode].filter(Boolean).join(" - ");
    case "beat": return [item.name, item.code].filter(Boolean).join(" - ");
    case "practice_location": return [item.clinic_name, item.location_type, item.city].filter(Boolean).join(" - ");
    default: return item.name;
  }
}

function canApproveRow(request: MasterRequestSummary) {
  return request.status === "submitted" || request.status === "under_review";
}

function canStartReviewRow(request: MasterRequestSummary) {
  return request.status === "submitted";
}

function canMergeRejectReturn(request: MasterRequestSummary) {
  return request.status === "submitted" || request.status === "under_review";
}

function canMergeRow(request: MasterRequestSummary) {
  return canMergeRejectReturn(request) && request.master_type !== "retailer_location_update";
}
function ActionModal({ request, mode, note, setNote, mergeSearch, setMergeSearch, selectedMergeId, setSelectedMergeId, mergeTargets, busy, onClose, onConfirm }: { request?: MasterRequestDetail; mode: NonNullable<ModalState>["type"]; note: string; setNote: (v: string) => void; mergeSearch: string; setMergeSearch: (v: string) => void; selectedMergeId: string; setSelectedMergeId: (v: string) => void; mergeTargets: MasterRecord[]; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  if (!request) return null;
  const title = mode === "approve" ? "Approve Request" : mode === "reject" ? "Reject Request" : mode === "merge" ? "Merge Request" : mode === "start_review" ? "Start Review" : "Return Request";
  const confirmLabel = mode === "approve" ? "Approve" : mode === "reject" ? "Reject" : mode === "merge" ? "Merge" : mode === "start_review" ? "Start Review" : "Return";
  const disabled = busy || ((mode === "reject" || mode === "return") && !note.trim()) || (mode === "merge" && !selectedMergeId);
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-sm dark:bg-black/60">
      <div className="mx-auto mt-12 w-full max-w-3xl rounded-3xl bg-white shadow-soft dark:bg-surface-elevated dark:shadow-none">
        <div className="flex items-start justify-between border-b border-slate-100 p-5 dark:border-line">
          <div>
            <h3 className="text-xl font-black text-brand-900 dark:text-brand-200">{title}</h3>
            <p className="mt-1 text-sm text-slate-500">{request.requested_name}</p>
          </div>
          <Button variant="secondary" onClick={onClose}><X size={16} /></Button>
        </div>
        <div className="space-y-4 p-5">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-line dark:bg-surface-muted/60">
            <div className="flex flex-wrap items-center gap-2"><MasterRequestStatusBadge status={request.status} /><span className="text-sm font-bold text-slate-600">{masterTypeLabel(request.master_type)}</span><span className="text-sm text-slate-500">{requestNumber(request.id)}</span></div>
            <div className="mt-4"><ValuesTable values={request.values} /></div>
          </div>
          {mode === "merge" ? <div className="space-y-3"><label className="relative block"><Search size={15} className="absolute left-3 top-3 text-slate-400" /><input className="pl-9" placeholder={`Search existing ${masterTypeLabel(request.master_type).toLowerCase()}`} value={mergeSearch} onChange={(event) => setMergeSearch(event.target.value)} /></label><select value={selectedMergeId} onChange={(event) => setSelectedMergeId(event.target.value)}><option value="">Select existing {masterTypeLabel(request.master_type)}</option>{mergeTargets.map((item) => <option key={item.id} value={item.id}>{formatMasterLabel(request.master_type, item)}</option>)}</select><textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional merge comment" /></div> : null}
          {mode === "reject" ? <textarea rows={4} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Reason for rejection" /> : null}
          {mode === "return" ? <textarea rows={4} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Reason for return" /> : null}
          {mode === "start_review" ? <textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional review note" /> : null}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={disabled} onClick={onConfirm}>{busy ? "Working..." : confirmLabel}</Button></div>
        </div>
      </div>
    </div>
  );
}
export default function MasterRequestsPage() {
  const authUser = useAuthStore((state) => state.user);
  const currentUser = useQuery({ queryKey: ["me"], queryFn: me, enabled: !authUser, staleTime: 60000 });
  const effectiveUser = authUser ?? currentUser.data;
  const canView = hasPermission(effectiveUser, "master_requests.review") || hasPermission(effectiveUser, "master_requests.view_team");
  const canApprove = hasPermission(effectiveUser, "master_requests.approve");
  const canReject = hasPermission(effectiveUser, "master_requests.reject");
  const canMerge = hasPermission(effectiveUser, "master_requests.merge");
  const canAssign = hasPermission(effectiveUser, "master_requests.assign_reviewer") || hasPermission(effectiveUser, "master_requests.review");
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<MasterRequestStatus | "">("submitted");
  const [masterType, setMasterType] = useState<MasterRequestType | "">("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalState>(null);
  const [note, setNote] = useState("");
  const [mergeSearch, setMergeSearch] = useState("");
  const [selectedMergeId, setSelectedMergeId] = useState("");

  const requests = useQuery({ queryKey: ["admin-master-requests", page, search, status, masterType], queryFn: () => listAdminMasterRequests({ page, size: 20, search, status, master_type: masterType }), enabled: canView });
  const selectedRequest = useQuery({ queryKey: ["admin-master-request", modal?.requestId], queryFn: () => getAdminMasterRequest(modal!.requestId), enabled: !!modal?.requestId && canView });
  const mergeTargets = useQuery({ queryKey: ["master-request-merge-targets", selectedRequest.data?.master_type, mergeSearch], enabled: modal?.type === "merge" && !!selectedRequest.data && !!mergeSearchEndpoints[selectedRequest.data.master_type], queryFn: async () => normalizeApiList<MasterRecord>(await api<Page<MasterRecord>>(pageUrl(mergeSearchEndpoints[selectedRequest.data!.master_type]!, { size: 50, is_active: true, search: mergeSearch || undefined }))) });

  const pages = useMemo(() => !requests.data ? 1 : Math.max(1, Math.ceil(requests.data.total / requests.data.size)), [requests.data]);
  const items = requests.data?.items ?? [];
  const refreshAll = async () => Promise.all([qc.invalidateQueries({ queryKey: ["admin-master-requests"] }), qc.invalidateQueries({ queryKey: ["admin-master-request"] }), qc.invalidateQueries({ queryKey: ["notifications"] }), qc.invalidateQueries({ queryKey: ["audit-logs"] })]);
  const closeModal = () => { setModal(null); setNote(""); setMergeSearch(""); setSelectedMergeId(""); };

  const action = useMutation({
    mutationFn: async () => {
      if (!modal) throw new Error("No action selected");
      if (modal.type === "approve") {
        const current = selectedRequest.data;
        if (current?.status === "submitted") {
          await startReviewMasterRequest(modal.requestId, null, "Started automatically from quick approve");
        }
        return approveMasterRequest(modal.requestId);
      }
      if (modal.type === "reject") return rejectMasterRequest(modal.requestId, note);
      if (modal.type === "merge") return mergeMasterRequest(modal.requestId, selectedMergeId, note);
      if (modal.type === "start_review") return startReviewMasterRequest(modal.requestId, null, note);
      return returnMasterRequest(modal.requestId, note);
    },
    onSuccess: async (result) => {
      await refreshAll();
      toast({ title: "Request updated", description: result.message, tone: "success" });
      closeModal();
    },
    onError: (error) => toast({ title: "Could not update request", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  return (
    <AppShell>
      <div className="space-y-5">
        <PageHeader
          title="Master Requests"
          description="Review field-created master requests and resolve them into official records without blocking survey submission."
          meta={<p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Configuration</p>}
        />
        {!canView ? <Card className="rounded-2xl border-slate-200 p-6 shadow-sm"><h3 className="text-lg font-black text-brand-900 dark:text-brand-200">Access denied</h3><p className="mt-2 text-sm text-slate-500">You do not have permission to review master requests.</p></Card> : <>
          <Card className="rounded-2xl border-slate-200 p-4 shadow-sm"><div className="grid gap-3 lg:grid-cols-[1.5fr_220px_220px]"><label className="relative"><Search size={15} className="absolute left-3 top-3 text-slate-400" /><input className="pl-9" placeholder="Search request no, name, requester" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label><select value={status} onChange={(event) => { setStatus(event.target.value as MasterRequestStatus | ""); setPage(1); }}>{statusOptions.map((option) => <option key={option.label} value={option.value}>{option.label}</option>)}</select><select value={masterType} onChange={(event) => { setMasterType(event.target.value as MasterRequestType | ""); setPage(1); }}>{typeOptions.map((option) => <option key={option.label} value={option.value}>{option.label}</option>)}</select></div></Card>
          <Card className="overflow-hidden rounded-2xl border-slate-200 shadow-sm">
            {requests.isLoading ? <div className="p-4"><LoadingState rows={6} /></div> : requests.isError ? <div className="p-6"><ErrorState description="Could not load master requests right now." onRetry={() => requests.refetch()} /></div> : !items.length ? <div className="p-6"><EmptyState title="No master requests found" description="Try a broader search or change the status filter." /></div> : <><div className="overflow-x-auto"><table className="min-w-full"><thead><tr className="border-b border-slate-100 text-left text-[11px] font-black uppercase tracking-wide text-slate-400"><th className="px-4 py-3">Request No</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Requested By</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Created Date</th><th className="px-4 py-3">Actions</th></tr></thead><tbody>{items.map((request) => <tr key={request.id} className="border-b border-slate-100 align-top"><td className="px-4 py-4"><p className="font-black text-brand-900">{requestNumber(request.id)}</p><p className="text-xs text-slate-400">{request.id.slice(0, 8)}</p></td><td className="px-4 py-4 text-sm font-bold text-slate-700">{masterTypeLabel(request.master_type)}</td><td className="px-4 py-4"><p className="font-black text-brand-900">{request.requested_name}</p><p className="text-xs text-slate-500">{duplicateCount(request)} duplicate matches</p></td><td className="px-4 py-4 text-sm text-slate-600">{request.requester_name}</td><td className="px-4 py-4"><MasterRequestStatusBadge status={request.status} /></td><td className="px-4 py-4 text-sm text-slate-600">{formatShortDate(request.created_at)}</td><td className="px-4 py-4"><div className="flex flex-wrap gap-2"><Link href={`/admin/master-requests/${request.id}`}><Button variant="secondary">View</Button></Link>{canApprove && canApproveRow(request) ? <Button onClick={() => setModal({ type: "approve", requestId: request.id })}>Approve</Button> : null}{canAssign && canStartReviewRow(request) ? <Button variant="secondary" onClick={() => setModal({ type: "start_review", requestId: request.id })}>Start Review</Button> : null}{canReject && canMergeRejectReturn(request) ? <Button variant="secondary" onClick={() => setModal({ type: "reject", requestId: request.id })}>Reject</Button> : null}{canMerge && canMergeRow(request) ? <Button variant="secondary" onClick={() => setModal({ type: "merge", requestId: request.id })}>Merge</Button> : null}{canAssign && request.status === "under_review" ? <Button variant="secondary" onClick={() => setModal({ type: "return", requestId: request.id })}>Return</Button> : null}</div></td></tr>)}</tbody></table></div><div className="flex items-center justify-between gap-3 p-4"><p className="text-sm text-slate-500">Showing {items.length} of {requests.data?.total ?? items.length} requests.</p><div className="flex gap-2"><Button variant="secondary" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</Button><Button variant="secondary" disabled={page >= pages} onClick={() => setPage((current) => Math.min(pages, current + 1))}>Next</Button></div></div></>}
          </Card>
        </>}
        {modal ? <ActionModal request={selectedRequest.data} mode={modal.type} note={note} setNote={setNote} mergeSearch={mergeSearch} setMergeSearch={setMergeSearch} selectedMergeId={selectedMergeId} setSelectedMergeId={setSelectedMergeId} mergeTargets={mergeTargets.data ?? []} busy={action.isPending || selectedRequest.isLoading} onClose={closeModal} onConfirm={() => action.mutate()} /> : null}
      </div>
    </AppShell>
  );
}



