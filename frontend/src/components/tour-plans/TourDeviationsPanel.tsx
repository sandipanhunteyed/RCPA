"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { me } from "@/lib/auth";

type DeviationItem = {
  day_id: string;
  plan_month: string;
  user_name?: string | null;
  plan_date: string;
  activity_type: string;
  planned_doctor_name?: string | null;
  planned_retailer_name?: string | null;
  planned_territory_name?: string | null;
  actual_visits: { type: string; entity_name?: string | null }[];
  computed_status: string;
  deviation_reason?: string | null;
  rescheduled_to_date?: string | null;
  deviation_approval_status: string;
  deviation_review_notes?: string | null;
};

type DeviationsResponse = {
  items: DeviationItem[];
  unplanned_days: { user_id: string; visit_date: string; actual_visits: { type: string; entity_name?: string | null }[]; computed_status: string }[];
};

const TONE: Record<string, "green" | "amber" | "red" | "blue" | "slate"> = {
  completed: "green",
  approved_cancellation: "blue",
  rescheduled: "amber",
  partial_visit: "amber",
  missed: "red",
  unplanned: "red",
  planned: "slate",
};

export function TourDeviationsPanel({ planMonth }: { planMonth: string }) {
  const auth = useQuery({ queryKey: ["me"], queryFn: me });
  const qc = useQueryClient();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [rescheduleDates, setRescheduleDates] = useState<Record<string, string>>({});
  const isManagerOrAdmin = ["admin", "super_admin", "manager"].includes(auth.data?.role ?? "");

  const deviations = useQuery({
    queryKey: ["tour-plan-deviations", planMonth],
    queryFn: () => api<DeviationsResponse>(`/tour-plans/deviations?plan_month=${encodeURIComponent(planMonth)}`),
  });

  async function submitDeviation(dayId: string, defaultStatus: string) {
    const reason = (reasons[dayId] ?? "").trim();
    if (!reason) {
      toast({ title: "Deviation remark is mandatory", tone: "error" });
      return;
    }
    await api(`/tour-plans/days/${dayId}/deviation`, {
      method: "POST",
      body: JSON.stringify({
        deviation_status: statuses[dayId] || defaultStatus,
        deviation_reason: reason,
        rescheduled_to_date: rescheduleDates[dayId] || null,
      }),
    });
    toast({ title: "Deviation submitted for manager review", tone: "success" });
    await qc.invalidateQueries({ queryKey: ["tour-plan-deviations"] });
  }

  async function reviewDeviation(dayId: string, status: "approved" | "rejected") {
    await api(`/tour-plans/days/${dayId}/deviation-review`, {
      method: "POST",
      body: JSON.stringify({ status }),
    });
    toast({ title: `Deviation ${status}`, tone: "success" });
    await qc.invalidateQueries({ queryKey: ["tour-plan-deviations"] });
  }

  return (
    <Card className="mt-6 p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <AlertTriangle size={17} className="text-amber-600" /> Tour Plan Deviation & Approval ({planMonth})
          </h2>
          <p className="text-xs text-slate-500">Reconciles Planned MTP/STP against actual Doctor, Chemist, and Stockist visits.</p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">Date / MR</th>
              <th className="py-2 pr-3">Planned Activity</th>
              <th className="py-2 pr-3">Actual Execution</th>
              <th className="py-2 pr-3">Result</th>
              <th className="py-2 pr-3">Deviation Reason & Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(deviations.data?.items ?? []).map((it) => (
              <tr key={it.day_id}>
                <td className="py-2.5 pr-3">
                  <div className="font-semibold text-slate-900">{it.plan_date}</div>
                  <div className="text-slate-500">{it.user_name ?? "-"}</div>
                </td>
                <td className="py-2.5 pr-3">
                  <div className="font-medium text-slate-900">
                    {it.planned_doctor_name || it.planned_retailer_name || it.planned_territory_name || it.activity_type}
                  </div>
                  <div className="text-[11px] text-slate-500">{it.activity_type}</div>
                </td>
                <td className="py-2.5 pr-3">
                  {it.actual_visits.length > 0
                    ? it.actual_visits.map((a, i) => <div key={i}>{a.type}: {a.entity_name || "-"}</div>)
                    : <span className="text-slate-400">No visit recorded</span>}
                </td>
                <td className="py-2.5 pr-3">
                  <Badge tone={TONE[it.computed_status] ?? "slate"}>{it.computed_status.replaceAll("_", " ")}</Badge>
                  {it.deviation_approval_status !== "none" && (
                    <div className="mt-1 text-[11px] font-semibold text-slate-600">Review: {it.deviation_approval_status}</div>
                  )}
                </td>
                <td className="py-2.5 pr-3">
                  {it.deviation_reason ? (
                    <div>
                      <div className="font-medium text-slate-800">{it.deviation_reason}</div>
                      {it.rescheduled_to_date && <div className="text-[11px] text-amber-700">Rescheduled to {it.rescheduled_to_date}</div>}
                      {isManagerOrAdmin && it.deviation_approval_status === "pending" && (
                        <div className="mt-1.5 flex gap-1.5">
                          <Button size="sm" onClick={() => void reviewDeviation(it.day_id, "approved")}><CheckCircle2 size={12} /> Approve</Button>
                          <Button variant="danger" size="sm" onClick={() => void reviewDeviation(it.day_id, "rejected")}><XCircle size={12} /> Reject</Button>
                        </div>
                      )}
                    </div>
                  ) : it.computed_status !== "completed" && it.computed_status !== "planned" ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={statuses[it.day_id] ?? it.computed_status}
                        onChange={(e) => setStatuses((p) => ({ ...p, [it.day_id]: e.target.value }))}
                        className="rounded border border-slate-200 px-2 py-1 text-xs"
                      >
                        <option value="missed">Missed</option>
                        <option value="unplanned">Unplanned</option>
                        <option value="approved_cancellation">Approved Cancellation</option>
                        <option value="rescheduled">Rescheduled</option>
                        <option value="partial_visit">Partial Visit</option>
                      </select>
                      {(statuses[it.day_id] === "rescheduled") && (
                        <input
                          type="date"
                          value={rescheduleDates[it.day_id] ?? ""}
                          onChange={(e) => setRescheduleDates((p) => ({ ...p, [it.day_id]: e.target.value }))}
                          className="rounded border border-slate-200 px-2 py-1 text-xs"
                        />
                      )}
                      <input
                        placeholder="Mandatory deviation remark..."
                        value={reasons[it.day_id] ?? ""}
                        onChange={(e) => setReasons((p) => ({ ...p, [it.day_id]: e.target.value }))}
                        className="min-w-[180px] rounded border border-slate-200 px-2 py-1 text-xs"
                      />
                      <Button size="sm" onClick={() => void submitDeviation(it.day_id, it.computed_status)}>Submit</Button>
                    </div>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
              </tr>
            ))}
            {(deviations.data?.items ?? []).length === 0 && (
              <tr><td colSpan={5} className="py-6 text-center text-slate-500">No planned tour days for {planMonth}.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
