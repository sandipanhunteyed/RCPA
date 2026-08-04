"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHelp } from "@/components/shared/PageHelp";
import { api, pageUrl } from "@/lib/api";
import { approveLeaveRequest, fetchLeaveRequests, rejectLeaveRequest } from "@/lib/leaveApi";
import type { LeaveRequestStatus } from "@/types/leave";
import type { Page as PageType } from "@/types/master";

type UserOption = { id: string; name: string; email: string };

const STATUS_OPTIONS: { value: LeaveRequestStatus | ""; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
];

const STATUS_TONE: Record<string, "green" | "amber" | "slate" | "red"> = { pending: "amber", approved: "green", rejected: "red", cancelled: "slate" };

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function AdminLeaveRequestsPage() {
  const qc = useQueryClient();
  const [userId, setUserId] = useState("");
  const [status, setStatus] = useState<LeaveRequestStatus | "">("pending");
  const [reviewTarget, setReviewTarget] = useState<{ id: string; action: "approve" | "reject" } | null>(null);
  const [remarks, setRemarks] = useState("");

  const users = useQuery({ queryKey: ["users", "leave-filter"], queryFn: () => api<PageType<UserOption>>(pageUrl("/users", { size: 200 })) });
  const list = useQuery({
    queryKey: ["leave-requests-admin", userId, status],
    queryFn: () => fetchLeaveRequests({ user_id: userId || undefined, status: status || undefined, size: 100 }),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["leave-requests-admin"] });

  const approve = useMutation({
    mutationFn: ({ id, remarks }: { id: string; remarks: string }) => approveLeaveRequest(id, remarks || undefined),
    onSuccess: () => {
      invalidate();
      setReviewTarget(null);
      setRemarks("");
      toast({ title: "Leave request approved", description: "Attendance has been marked for those dates.", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not approve this request", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const reject = useMutation({
    mutationFn: ({ id, remarks }: { id: string; remarks: string }) => rejectLeaveRequest(id, remarks),
    onSuccess: () => {
      invalidate();
      setReviewTarget(null);
      setRemarks("");
      toast({ title: "Leave request rejected", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not reject this request", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  function submitReview() {
    if (!reviewTarget) return;
    if (reviewTarget.action === "approve") approve.mutate({ id: reviewTarget.id, remarks });
    else {
      if (!remarks.trim()) return;
      reject.mutate({ id: reviewTarget.id, remarks });
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Operations</p>
          <h2 className="text-2xl font-black tracking-tight text-brand-900">Leave Approvals</h2>
          <p className="text-sm text-slate-500">Review leave requests from your team.</p>
        </div>

        <PageHelp
          purpose="Review and act on leave requests. Approving one automatically marks Attendance as on_leave for every date in the range; rejecting requires a reason."
          workflow={["Filter by employee or status", "Approve or Reject each pending request", "Managers only see and act on their own direct reports; admins see everyone"]}
          nextStep="Approved leave shows up immediately in Attendance and the Dashboard's attendance widget."
        />

        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Employee</span>
              <select value={userId} onChange={(event) => setUserId(event.target.value)}>
                <option value="">All employees</option>
                {(users.data?.items ?? []).map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Status</span>
              <select value={status} onChange={(event) => setStatus(event.target.value as LeaveRequestStatus | "")}>
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
          </div>
        </Card>

        <Card className="overflow-hidden">
          {list.isLoading ? (
            <div className="p-6 text-sm text-slate-500">Loading leave requests...</div>
          ) : list.isError ? (
            <div className="p-6 text-sm text-rose-600">Could not load leave requests right now.</div>
          ) : !list.data?.items.length ? (
            <div className="p-8 text-center text-sm text-slate-500">No leave requests match the selected filters.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                  <tr>
                    <th className="p-4">Employee</th>
                    <th className="p-4">Leave Type</th>
                    <th className="p-4">Dates</th>
                    <th className="p-4">Days</th>
                    <th className="p-4">Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((request) => (
                    <tr key={request.id} className="border-t border-slate-100">
                      <td className="p-4 font-bold text-slate-800">{request.user_name ?? "Unknown"}</td>
                      <td className="p-4 text-slate-600">{request.leave_type_name}</td>
                      <td className="p-4 text-slate-600">{formatDate(request.start_date)} - {formatDate(request.end_date)}</td>
                      <td className="p-4 text-slate-600">{request.total_days}</td>
                      <td className="p-4"><Badge tone={STATUS_TONE[request.status] ?? "slate"}>{request.status}</Badge></td>
                      <td className="p-4">
                        <div className="flex justify-end gap-2">
                          {request.status === "pending" && (
                            <>
                              <Button variant="secondary" onClick={() => { setReviewTarget({ id: request.id, action: "approve" }); setRemarks(""); }}>
                                <Check size={15} /> Approve
                              </Button>
                              <Button variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => { setReviewTarget({ id: request.id, action: "reject" }); setRemarks(""); }}>
                                <X size={15} /> Reject
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {reviewTarget && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-slate-950/35 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/70 bg-white p-5 shadow-soft">
            <h2 className="text-lg font-black text-brand-900">{reviewTarget.action === "approve" ? "Approve Leave Request" : "Reject Leave Request"}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {reviewTarget.action === "approve" ? "Attendance will be marked on_leave for every date in this request." : "A reason is required so the employee knows why."}
            </p>
            <label className="mt-4 block text-sm">
              <span className="text-xs text-slate-500">Remarks{reviewTarget.action === "reject" ? " (required)" : " (optional)"}</span>
              <textarea value={remarks} onChange={(event) => setRemarks(event.target.value)} rows={3} />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setReviewTarget(null)}>Cancel</Button>
              <Button
                type="button"
                disabled={(reviewTarget.action === "reject" && !remarks.trim()) || approve.isPending || reject.isPending}
                onClick={submitReview}
              >
                {approve.isPending || reject.isPending ? "Saving..." : reviewTarget.action === "approve" ? "Approve" : "Reject"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
