"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Send, XCircle } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHelp } from "@/components/shared/PageHelp";
import { api, pageUrl } from "@/lib/api";
import { applyForLeave, cancelLeaveRequest, fetchLeaveBalance, fetchMyLeaveRequests } from "@/lib/leaveApi";
import type { Page as PageType } from "@/types/master";
import type { LeaveType } from "@/types/leave";

const STATUS_TONE: Record<string, "green" | "amber" | "slate" | "red"> = { pending: "amber", approved: "green", rejected: "red", cancelled: "slate" };

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function LeaveRequestsPage() {
  const qc = useQueryClient();
  const [leaveTypeId, setLeaveTypeId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");

  const leaveTypes = useQuery({ queryKey: ["leave-types"], queryFn: () => api<PageType<LeaveType>>(pageUrl("/leave-types", { size: 50 })) });
  const balance = useQuery({ queryKey: ["leave-balance"], queryFn: () => fetchLeaveBalance() });
  const history = useQuery({ queryKey: ["my-leave-requests"], queryFn: () => fetchMyLeaveRequests({ size: 50 }) });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["leave-balance"] });
    qc.invalidateQueries({ queryKey: ["my-leave-requests"] });
  };

  const apply = useMutation({
    mutationFn: applyForLeave,
    onSuccess: () => {
      invalidate();
      setLeaveTypeId("");
      setStartDate("");
      setEndDate("");
      setReason("");
      toast({ title: "Leave request submitted", description: "Your manager will review it.", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not submit leave request", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const cancel = useMutation({
    mutationFn: cancelLeaveRequest,
    onSuccess: () => {
      invalidate();
      toast({ title: "Leave request cancelled", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not cancel this request", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  function handleSubmit() {
    if (!leaveTypeId || !startDate || !endDate) return;
    apply.mutate({ leave_type_id: leaveTypeId, start_date: startDate, end_date: endDate, reason: reason || null });
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Operations</p>
          <h2 className="text-2xl font-black tracking-tight text-brand-900">Leave Requests</h2>
          <p className="text-sm text-slate-500">Apply for leave and track your requests.</p>
        </div>

        <PageHelp
          purpose="Apply for leave against your company's leave types, and track approval status. Once approved, your Attendance is marked as on_leave automatically for those dates."
          workflow={["Pick a leave type and date range below", "Submit -- your direct manager (or an admin) will review it", "Cancel a request yourself while it's still pending"]}
          nextStep="Check your remaining balance per leave type before applying."
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(balance.data?.balances ?? []).map((item) => (
            <Card key={item.leave_type_id} className="p-4">
              <p className="text-xs font-black uppercase tracking-wide text-slate-400">{item.leave_type_name}</p>
              <p className="mt-1 text-2xl font-black text-brand-900">{item.remaining_days}</p>
              <p className="text-xs text-slate-500">of {item.annual_quota_days} days remaining</p>
            </Card>
          ))}
          {!balance.isLoading && !balance.data?.balances.length && (
            <Card className="p-4 sm:col-span-2 lg:col-span-4">
              <p className="text-sm text-slate-500">No leave types have been configured yet. Ask an administrator to set them up under Masters.</p>
            </Card>
          )}
        </div>

        <Card className="p-5">
          <h3 className="font-black text-brand-900">Apply for Leave</h3>
          <div className="mt-3 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Leave Type</span>
              <select value={leaveTypeId} onChange={(event) => setLeaveTypeId(event.target.value)}>
                <option value="">Select leave type</option>
                {(leaveTypes.data?.items ?? []).map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-xs text-slate-500">From</span>
              <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
            </label>
            <label className="block text-sm">
              <span className="text-xs text-slate-500">To</span>
              <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
            </label>
            <label className="block text-sm lg:col-span-1">
              <span className="text-xs text-slate-500">Reason (optional)</span>
              <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Family function" />
            </label>
          </div>
          <Button type="button" className="mt-4" disabled={!leaveTypeId || !startDate || !endDate || apply.isPending} onClick={handleSubmit}>
            <Send size={15} /> {apply.isPending ? "Submitting..." : "Submit Request"}
          </Button>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 p-4">
            <h3 className="font-black text-brand-900">My Requests</h3>
          </div>
          {history.isLoading ? (
            <div className="p-6 text-sm text-slate-500">Loading...</div>
          ) : history.isError ? (
            <div className="p-6 text-sm text-rose-600">Could not load your leave requests.</div>
          ) : !history.data?.items.length ? (
            <div className="p-8 text-center text-sm text-slate-500">
              <CalendarDays className="mx-auto mb-2 text-slate-300" size={28} />
              No leave requests yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.data.items.map((request) => (
                <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="font-bold text-slate-800">
                      {request.leave_type_name} &middot; {formatDate(request.start_date)} - {formatDate(request.end_date)} ({request.total_days}d)
                    </p>
                    {request.reason && <p className="text-xs text-slate-500">{request.reason}</p>}
                    {request.review_remarks && <p className="mt-1 text-xs text-slate-500">Reviewer: {request.review_remarks}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={STATUS_TONE[request.status] ?? "slate"}>{request.status}</Badge>
                    {request.status === "pending" && (
                      <Button variant="ghost" className="text-rose-600 hover:bg-rose-50" disabled={cancel.isPending} onClick={() => cancel.mutate(request.id)}>
                        <XCircle size={15} /> Cancel
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
