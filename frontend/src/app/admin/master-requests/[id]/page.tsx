"use client";

import { useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import { me } from "@/lib/auth";
import { getAdminMasterRequest, mergeMasterRequest, approveMasterRequest, rejectMasterRequest, startReviewMasterRequest } from "@/lib/masterRequestsApi";
import { hasPermission } from "@/lib/permissions";
import { useAuthStore } from "@/stores/authStore";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import { CommentsList, DuplicateMatchList, formatDateTime, MasterRequestStatusBadge, masterTypeLabel, requestNumber, TimelineList, ValuesTable } from "@/components/master-requests/ui";
import type { MasterRecord, Page } from "@/types/master";
import type { MasterRequestType } from "@/types/masterRequest";

const mergeSearchEndpoints: Partial<Record<MasterRequestType, string>> = {
  doctor: "/doctors",
  retailer: "/retailers",
  hospital: "/hospitals",
  competitor: "/competitors",
  territory: "/territories",
  beat: "/beats",
  practice_location: "/doctor-practice-locations",
};

function formatMasterLabel(type: MasterRequestType, item: MasterRecord) {
  switch (type) {
    case "doctor":
      return [item.name, item.doctor_code, item.phone].filter(Boolean).join(" - ");
    case "retailer":
      return [item.name, item.retailer_code, item.phone].filter(Boolean).join(" - ");
    case "hospital":
      return [item.name, item.hospital_code, item.city].filter(Boolean).join(" - ");
    case "competitor":
      return [item.name, item.product_name || item.product, item.brand].filter(Boolean).join(" - ");
    case "territory":
      return [item.name, item.area, item.city, item.pincode].filter(Boolean).join(" - ");
    case "beat":
      return [item.name, item.code].filter(Boolean).join(" - ");
    case "practice_location":
      return [item.clinic_name, item.location_type, item.city].filter(Boolean).join(" - ");
    default:
      return item.name;
  }
}

export default function MasterRequestDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const authUser = useAuthStore((state) => state.user);
  const currentUser = useQuery({ queryKey: ["me"], queryFn: me, enabled: !authUser, staleTime: 60_000 });
  const effectiveUser = authUser ?? currentUser.data;
  const canView = hasPermission(effectiveUser, "master_requests.review") || hasPermission(effectiveUser, "master_requests.view_team");
  const canApprove = hasPermission(effectiveUser, "master_requests.approve");
  const canReject = hasPermission(effectiveUser, "master_requests.reject");
  const canMerge = hasPermission(effectiveUser, "master_requests.merge");
  const canAssign = hasPermission(effectiveUser, "master_requests.assign_reviewer") || hasPermission(effectiveUser, "master_requests.review");
  const requestId = params?.id;

  const [rejectReason, setRejectReason] = useState("");
  const [returnReason, setReturnReason] = useState("");
  const [mergeSearch, setMergeSearch] = useState("");
  const [selectedMergeId, setSelectedMergeId] = useState("");
  const [mergeComment, setMergeComment] = useState("");

  const detail = useQuery({
    queryKey: ["admin-master-request", requestId],
    queryFn: () => getAdminMasterRequest(requestId),
    enabled: !!requestId && canView,
  });

  const request = detail.data;

  const canMergeThisType = Boolean(request && mergeSearchEndpoints[request.master_type]);

  const mergeTargets = useQuery({
    queryKey: ["master-request-merge-targets", request?.master_type, mergeSearch],
    enabled: !!request && canMerge && canMergeThisType,
    queryFn: async () => {
      const endpoint = mergeSearchEndpoints[request!.master_type]!;
      const response = await api<Page<MasterRecord>>(pageUrl(endpoint, { size: 50, is_active: true, search: mergeSearch || undefined }));
      return normalizeApiList<MasterRecord>(response);
    },
  });

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-master-request", requestId] }),
      queryClient.invalidateQueries({ queryKey: ["admin-master-requests"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] }),
    ]);
  };

  const reviewMutation = useMutation({
    mutationFn: () => startReviewMasterRequest(requestId),
    onSuccess: async (result) => {
      await refreshAll();
      toast({ title: "Request moved to review", description: result.message, tone: "success" });
    },
    onError: (error) => toast({ title: "Could not start review", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const approveMutation = useMutation({
    mutationFn: () => approveMasterRequest(requestId),
    onSuccess: async (result) => {
      await refreshAll();
      toast({ title: "Request approved", description: result.message, tone: "success" });
    },
    onError: (error) => toast({ title: "Could not approve request", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const rejectMutation = useMutation({
    mutationFn: () => rejectMasterRequest(requestId, rejectReason),
    onSuccess: async (result) => {
      await refreshAll();
      setRejectReason("");
      toast({ title: "Request rejected", description: result.message, tone: "success" });
    },
    onError: (error) => toast({ title: "Could not reject request", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const returnMutation = useMutation({
    mutationFn: async () =>
      api(`/admin/master-requests/${requestId}/return`, {
        method: "POST",
        body: JSON.stringify({ reason: returnReason }),
      }),
    onSuccess: async () => {
      await refreshAll();
      setReturnReason("");
      toast({ title: "Request returned", description: "The requester can now revise and resubmit it.", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not return request", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const mergeMutation = useMutation({
    mutationFn: () => mergeMasterRequest(requestId, selectedMergeId, mergeComment),
    onSuccess: async (result) => {
      await refreshAll();
      setSelectedMergeId("");
      setMergeComment("");
      toast({ title: "Request merged", description: result.message, tone: "success" });
    },
    onError: (error) => toast({ title: "Could not merge request", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const submittedValues = useMemo(() => request?.values ?? [], [request]);
  const duplicateMatches = useMemo(() => request?.duplicate_matches ?? [], [request]);
  const links = useMemo(() => request?.links ?? [], [request]);
  const comments = useMemo(() => request?.comments ?? [], [request]);

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => router.push("/admin/master-requests")}><ArrowLeft size={16} /> Back to Master Requests</Button>
        </div>

        {!canView ? (
          <Card className="rounded-2xl border-slate-200 p-6 shadow-sm">
            <h3 className="text-lg font-black text-brand-900">Access denied</h3>
            <p className="mt-2 text-sm text-slate-500">You do not have permission to review this request.</p>
          </Card>
        ) : detail.isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, index) => <div key={index} className="skeleton h-24 rounded-2xl" />)}
          </div>
        ) : detail.isError || !request ? (
          <Card className="rounded-2xl border-slate-200 p-6 shadow-sm">
            <h3 className="text-lg font-black text-brand-900">Could not load request</h3>
            <p className="mt-2 text-sm text-rose-600">The request could not be loaded right now.</p>
            <div className="mt-4">
              <Button variant="secondary" onClick={() => detail.refetch()}>Retry</Button>
            </div>
          </Card>
        ) : (
          <>
            <Card className="rounded-2xl border-slate-200 p-5 shadow-sm">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Master Request</p>
                  <h2 className="mt-1 text-2xl font-black tracking-tight text-brand-900">{request.requested_name}</h2>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <MasterRequestStatusBadge status={request.status} />
                    <span className="text-sm font-bold text-slate-600">{masterTypeLabel(request.master_type)}</span>
                    <span className="text-sm text-slate-500">{requestNumber(request.id)}</span>
                  </div>
                </div>
                <div className="grid gap-1 text-sm text-slate-600">
                  <p><span className="font-bold text-slate-700">Requested by:</span> {request.requester_name}</p>
                  <p><span className="font-bold text-slate-700">Reviewer:</span> {request.reviewer_name || "Not assigned"}</p>
                  <p><span className="font-bold text-slate-700">Created:</span> {formatDateTime(request.created_at)}</p>
                </div>
              </div>
            </Card>

            <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
              <div className="space-y-5">
                <Card className="rounded-2xl border-slate-200 p-5 shadow-sm">
                  <h3 className="text-lg font-black text-brand-900">Request details</h3>
                  <dl className="mt-4 grid gap-3 md:grid-cols-2">
                    <div><dt className="text-xs font-black uppercase tracking-wide text-slate-400">Request No</dt><dd className="mt-1 font-bold text-slate-700">{requestNumber(request.id)}</dd></div>
                    <div><dt className="text-xs font-black uppercase tracking-wide text-slate-400">Type</dt><dd className="mt-1 font-bold text-slate-700">{masterTypeLabel(request.master_type)}</dd></div>
                    <div><dt className="text-xs font-black uppercase tracking-wide text-slate-400">Requested By</dt><dd className="mt-1 font-bold text-slate-700">{request.requester_name}</dd></div>
                    <div><dt className="text-xs font-black uppercase tracking-wide text-slate-400">Status</dt><dd className="mt-1"><MasterRequestStatusBadge status={request.status} /></dd></div>
                    <div><dt className="text-xs font-black uppercase tracking-wide text-slate-400">Submitted</dt><dd className="mt-1 text-slate-600">{formatDateTime(request.submitted_at)}</dd></div>
                    <div><dt className="text-xs font-black uppercase tracking-wide text-slate-400">Resolved</dt><dd className="mt-1 text-slate-600">{formatDateTime(request.resolved_at)}</dd></div>
                  </dl>
                  {request.description ? <p className="mt-4 rounded-2xl bg-slate-50 p-3 text-sm text-slate-600">{request.description}</p> : null}
                </Card>

                <Card className="rounded-2xl border-slate-200 p-5 shadow-sm">
                  <h3 className="text-lg font-black text-brand-900">Submitted values</h3>
                  <div className="mt-4">
                    <ValuesTable values={submittedValues} />
                  </div>
                </Card>

                <Card className="rounded-2xl border-slate-200 p-5 shadow-sm">
                  <h3 className="text-lg font-black text-brand-900">Duplicate matches</h3>
                  <div className="mt-4">
                    <DuplicateMatchList matches={duplicateMatches} />
                  </div>
                </Card>

                <Card className="rounded-2xl border-slate-200 p-5 shadow-sm">
                  <h3 className="text-lg font-black text-brand-900">Comments</h3>
                  <div className="mt-4">
                    <CommentsList comments={comments} />
                  </div>
                </Card>
              </div>

              <div className="space-y-5">
                <Card className="rounded-2xl border-slate-200 p-5 shadow-sm">
                  <h3 className="text-lg font-black text-brand-900">Timeline</h3>
                  <div className="mt-4">
                    <TimelineList request={request} links={links} />
                  </div>
                </Card>

                {request.created_master_id ? (
                  <Card className="rounded-2xl border-slate-200 p-5 shadow-sm">
                    <h3 className="text-lg font-black text-brand-900">Resolved master</h3>
                    <p className="mt-3 text-sm text-slate-600">
                      {request.created_master_type || masterTypeLabel(request.master_type)} created / linked as
                      {" "}
                      <span className="font-bold text-brand-900">{request.created_master_id}</span>
                    </p>
                  </Card>
                ) : null}

                {request.status === "submitted" && canAssign ? (
                  <Card className="rounded-2xl border-slate-200 p-5 shadow-sm">
                    <h3 className="text-lg font-black text-brand-900">Start review</h3>
                    <p className="mt-2 text-sm text-slate-500">Move this request into under review before resolving it.</p>
                    <div className="mt-4">
                      <Button onClick={() => reviewMutation.mutate()} disabled={reviewMutation.isPending}>
                        {reviewMutation.isPending ? "Starting..." : "Start Review"}
                      </Button>
                    </div>
                  </Card>
                ) : null}

                <Card className="rounded-2xl border-slate-200 p-5 shadow-sm">
                  <h3 className="text-lg font-black text-brand-900">Resolve request</h3>
                  <p className="mt-2 text-sm text-slate-500">Approve, reject, merge, or return this request from one place.</p>

                  <div className="mt-5 space-y-5">
                    <div>
                      <h4 className="font-black text-brand-900">Approve</h4>
                      <p className="mt-1 text-sm text-slate-500">Create the official master and mark this request approved.</p>
                      <Button className="mt-3" disabled={!canApprove || request.status !== "under_review" || approveMutation.isPending} onClick={() => approveMutation.mutate()}>
                        {approveMutation.isPending ? "Approving..." : "Approve"}
                      </Button>
                    </div>

                    <div className="border-t border-slate-100 pt-5">
                      <h4 className="font-black text-brand-900">Reject</h4>
                      <textarea
                        className="mt-3"
                        rows={3}
                        value={rejectReason}
                        onChange={(event) => setRejectReason(event.target.value)}
                        placeholder="Reason for rejection"
                      />
                      <Button className="mt-3" variant="secondary" disabled={!canReject || request.status !== "under_review" || !rejectReason.trim() || rejectMutation.isPending} onClick={() => rejectMutation.mutate()}>
                        {rejectMutation.isPending ? "Rejecting..." : "Reject"}
                      </Button>
                    </div>

                    {canMergeThisType ? (
                    <div className="border-t border-slate-100 pt-5">
                      <h4 className="font-black text-brand-900">Merge</h4>
                      <p className="mt-1 text-sm text-slate-500">Link this request to an existing official master instead of creating a duplicate.</p>
                      <label className="relative mt-3 block">
                        <Search size={15} className="absolute left-3 top-3 text-slate-400" />
                        <input className="pl-9" placeholder={`Search existing ${masterTypeLabel(request.master_type).toLowerCase()}`} value={mergeSearch} onChange={(event) => setMergeSearch(event.target.value)} />
                      </label>
                      <select className="mt-3" value={selectedMergeId} onChange={(event) => setSelectedMergeId(event.target.value)}>
                        <option value="">Select existing {masterTypeLabel(request.master_type)}</option>
                        {(mergeTargets.data ?? []).map((item) => (
                          <option key={item.id} value={item.id}>{formatMasterLabel(request.master_type, item)}</option>
                        ))}
                      </select>
                      <textarea className="mt-3" rows={3} value={mergeComment} onChange={(event) => setMergeComment(event.target.value)} placeholder="Optional merge comment" />
                      <Button className="mt-3" variant="secondary" disabled={!canMerge || request.status !== "under_review" || !selectedMergeId || mergeMutation.isPending} onClick={() => mergeMutation.mutate()}>
                        {mergeMutation.isPending ? "Merging..." : "Merge"}
                      </Button>
                    </div>
                    ) : null}

                    <div className="border-t border-slate-100 pt-5">
                      <h4 className="font-black text-brand-900">Return</h4>
                      <textarea className="mt-3" rows={3} value={returnReason} onChange={(event) => setReturnReason(event.target.value)} placeholder="Reason for returning this request" />
                      <Button className="mt-3" variant="secondary" disabled={!canAssign || request.status !== "under_review" || !returnReason.trim() || returnMutation.isPending} onClick={() => returnMutation.mutate()}>
                        {returnMutation.isPending ? "Returning..." : "Return"}
                      </Button>
                    </div>
                  </div>
                </Card>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
