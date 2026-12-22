"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CheckCircle2, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import { me } from "@/lib/auth";
import { useBeats, useChemists, useDoctors, useStockists, useTerritories } from "@/lib/visitMasterOptions";
import { TourDeviationsPanel } from "@/components/tour-plans/TourDeviationsPanel";

type TourPlanDay = {
  id: string;
  tour_plan_id: string;
  plan_date: string;
  territory_id: string | null;
  territory_name: string | null;
  beat_id: string | null;
  beat_name: string | null;
  doctor_id: string | null;
  doctor_name: string | null;
  retailer_id: string | null;
  retailer_name: string | null;
  planned_calls: number;
  planned_visits: number;
  work_type: string;
  notes: string | null;
  execution_status: string;
};

type MonthlyTourPlan = {
  id: string;
  user_id: string;
  user_name: string | null;
  plan_month: string;
  title: string | null;
  status: string;
  review_notes: string | null;
  days: TourPlanDay[];
};

const currentMonth = () => new Date().toISOString().slice(0, 7);
const todayDate = () => new Date().toLocaleDateString("en-CA");

const STATUS_TONE: Record<string, "slate" | "blue" | "green" | "red"> = {
  draft: "slate",
  submitted: "blue",
  approved: "green",
  rejected: "red",
  planned: "slate",
  in_progress: "blue",
  completed: "green",
  skipped: "red",
};

export default function TourPlansPage() {
  const qc = useQueryClient();
  const auth = useQuery({ queryKey: ["me"], queryFn: me });
  const isManager = auth.data?.role === "admin" || auth.data?.role === "super_admin" || auth.data?.role === "manager";

  const [month, setMonth] = useState(currentMonth());
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [planDate, setPlanDate] = useState(todayDate());
  const [workType, setWorkType] = useState("field");
  const [territoryId, setTerritoryId] = useState("");
  const [beatId, setBeatId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [retailerId, setRetailerId] = useState("");
  const [stockistId, setStockistId] = useState("");
  const [editingDayId, setEditingDayId] = useState<string | null>(null);
  const [plannedCalls, setPlannedCalls] = useState("4");
  const [plannedVisits, setPlannedVisits] = useState("4");
  const [notes, setNotes] = useState("");

  const territories = useTerritories();
  const beats = useBeats();
  const doctors = useDoctors();
  const chemists = useChemists();
  const stockists = useStockists();
  const stockistIdSet = new Set((stockists.data ?? []).map((s) => s.id));

  const todayStp = useQuery({
    queryKey: ["stp-today"],
    queryFn: () => api<TourPlanDay[]>("/tour-plans/stp/today"),
  });

  const plans = useQuery({
    queryKey: ["tour-plans", month],
    queryFn: () => api<MonthlyTourPlan[]>(pageUrl("/tour-plans", { plan_month: month })),
  });

  const activePlan = (plans.data ?? []).find((p) => p.id === selectedPlanId) ?? (plans.data ?? [])[0] ?? null;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["tour-plans"] });
    qc.invalidateQueries({ queryKey: ["stp-today"] });
  };

  const createPlan = useMutation({
    mutationFn: () => api<MonthlyTourPlan>("/tour-plans", { method: "POST", body: JSON.stringify({ plan_month: month }) }),
    onSuccess: (created) => {
      setSelectedPlanId(created.id);
      invalidate();
      toast({ title: "Monthly Tour Plan ready", tone: "success" });
    },
    onError: (e) => toast({ title: "Could not create MTP", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const resetDayForm = () => {
    setEditingDayId(null);
    setDoctorId("");
    setRetailerId("");
    setStockistId("");
    setNotes("");
  };

  const addDay = useMutation({
    mutationFn: async () => {
      if (editingDayId) {
        return api(`/tour-plans/${activePlan!.id}/days/${editingDayId}`, {
          method: "PATCH",
          body: JSON.stringify({
            territory_id: territoryId || null,
            beat_id: beatId || null,
            doctor_id: doctorId || null,
            retailer_id: stockistId || retailerId || null,
            planned_calls: Number(plannedCalls || 0),
            planned_visits: Number(plannedVisits || 0),
            work_type: workType,
            notes: notes.trim() || null,
          }),
        });
      }
      if (retailerId && stockistId) {
        await api(`/tour-plans/${activePlan!.id}/days`, {
          method: "POST",
          body: JSON.stringify({
            plan_date: planDate,
            territory_id: territoryId || null,
            beat_id: beatId || null,
            doctor_id: doctorId || null,
            retailer_id: retailerId,
            planned_calls: Number(plannedCalls || 0),
            planned_visits: Number(plannedVisits || 0),
            work_type: workType,
            notes: notes.trim() || null,
          }),
        });
        return api(`/tour-plans/${activePlan!.id}/days`, {
          method: "POST",
          body: JSON.stringify({
            plan_date: planDate,
            territory_id: territoryId || null,
            beat_id: beatId || null,
            doctor_id: null,
            retailer_id: stockistId,
            planned_calls: 0,
            planned_visits: Number(plannedVisits || 0),
            work_type: workType,
            notes: notes.trim() ? `${notes.trim()} (Stockist Visit)` : "Stockist Visit",
          }),
        });
      }
      return api(`/tour-plans/${activePlan!.id}/days`, {
        method: "POST",
        body: JSON.stringify({
          plan_date: planDate,
          territory_id: territoryId || null,
          beat_id: beatId || null,
          doctor_id: doctorId || null,
          retailer_id: stockistId || retailerId || null,
          planned_calls: Number(plannedCalls || 0),
          planned_visits: Number(plannedVisits || 0),
          work_type: workType,
          notes: notes.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      const wasEditing = Boolean(editingDayId);
      invalidate();
      resetDayForm();
      toast({ title: wasEditing ? "MTP day updated" : "Daily plan added to MTP", tone: "success" });
    },
    onError: (e) => toast({ title: "Could not save day", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const updateDayStatus = useMutation({
    mutationFn: ({ planId, dayId, execution_status }: { planId: string; dayId: string; execution_status: string }) =>
      api(`/tour-plans/${planId}/days/${dayId}`, { method: "PATCH", body: JSON.stringify({ execution_status }) }),
    onSuccess: () => {
      invalidate();
      toast({ title: "STP status updated", tone: "success" });
    },
  });

  const deleteDay = useMutation({
    mutationFn: ({ planId, dayId }: { planId: string; dayId: string }) => api(`/tour-plans/${planId}/days/${dayId}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidate();
      toast({ title: "Plan row removed", tone: "success" });
    },
  });

  const submitPlan = useMutation({
    mutationFn: (planId: string) => api(`/tour-plans/${planId}/submit`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => {
      invalidate();
      toast({ title: "MTP submitted for approval", tone: "success" });
    },
  });

  const reviewPlan = useMutation({
    mutationFn: ({ planId, status }: { planId: string; status: "approved" | "rejected" }) =>
      api(`/tour-plans/${planId}/review`, { method: "POST", body: JSON.stringify({ status }) }),
    onSuccess: () => {
      invalidate();
      toast({ title: "MTP review saved", tone: "success" });
    },
  });

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Field Planning</p>
            <h1 className="text-2xl font-black tracking-tight text-brand-900">Tour Plans (MTP &amp; STP)</h1>
            <p className="text-sm text-slate-500">Monthly Tour Plans (MTP) for manager approval and Daily Tour Plans (STP) for field execution.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-auto shrink-0 rounded border bg-white px-3 py-1.5 text-sm" />
            <Button onClick={() => createPlan.mutate()} disabled={createPlan.isPending}>
              <Plus size={15} /> Create / Open My MTP
            </Button>
          </div>
        </div>

        {/* Today's STP */}
        <Card className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays size={18} className="text-brand-600" />
              <h2 className="text-lg font-bold text-slate-900">Today&apos;s Daily Tour Plan (STP — {todayDate()})</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/doctor-visits"><Button variant="secondary" size="sm">+ Doctor Visit</Button></Link>
              <Link href="/retailer-visits"><Button variant="secondary" size="sm">+ Chemist Visit</Button></Link>
              <Link href="/stockist-visits"><Button size="sm">+ Stockist Visit</Button></Link>
            </div>
          </div>
          {(todayStp.data ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">No STP entries scheduled for today. Add today&apos;s date to your Monthly Tour Plan below.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {(todayStp.data ?? []).map((day) => (
                <div key={day.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="space-y-0.5 text-sm">
                    <div className="font-semibold text-slate-900">
                      {day.territory_name || "Field Territory"} {day.beat_name ? `· ${day.beat_name}` : ""}
                    </div>
                    <div className="text-xs text-slate-600">
                      {day.doctor_name ? `Doctor: ${day.doctor_name} · ` : ""}
                      {day.retailer_name ? `${day.retailer_id && stockistIdSet.has(day.retailer_id) ? "Stockist" : "Chemist"}: ${day.retailer_name} · ` : ""}
                      Calls: {day.planned_calls} · Visits: {day.planned_visits}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={STATUS_TONE[day.execution_status] ?? "slate"}>{day.execution_status}</Badge>
                    {day.execution_status !== "completed" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => updateDayStatus.mutate({ planId: day.tour_plan_id, dayId: day.id, execution_status: "completed" })}
                      >
                        <CheckCircle2 size={14} /> Complete
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* MTP List */}
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">Monthly Tour Plans ({month})</h2>
            <div className="flex flex-wrap gap-2">
              {(plans.data ?? []).map((p) => (
                <Button key={p.id} size="sm" variant={activePlan?.id === p.id ? "primary" : "secondary"} onClick={() => setSelectedPlanId(p.id)}>
                  {p.user_name || "MR"} ({p.status})
                </Button>
              ))}
            </div>
          </div>

          {!activePlan ? (
            <p className="text-sm text-slate-500">No MTP found for {month}. Click &ldquo;Create / Open My MTP&rdquo; to start planning.</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-bold text-slate-900">{activePlan.user_name || "MR"} — {activePlan.title || activePlan.plan_month}</span>
                  <Badge tone={STATUS_TONE[activePlan.status] ?? "slate"}>{activePlan.status}</Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(activePlan.status === "draft" || activePlan.status === "rejected") && (
                    <Button size="sm" onClick={() => submitPlan.mutate(activePlan.id)} disabled={submitPlan.isPending}>
                      <Send size={14} /> Submit MTP
                    </Button>
                  )}
                  {isManager && activePlan.status === "submitted" && (
                    <>
                      <Button size="sm" onClick={() => reviewPlan.mutate({ planId: activePlan.id, status: "approved" })}>Approve MTP</Button>
                      <Button size="sm" variant="secondary" onClick={() => reviewPlan.mutate({ planId: activePlan.id, status: "rejected" })}>Reject MTP</Button>
                    </>
                  )}
                </div>
              </div>

              {/* Add STP day form */}
              <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-4">
                <label className="text-xs">Date<input type="date" value={planDate} onChange={(e) => setPlanDate(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" /></label>
                <label className="text-xs">Work Type
                  <select value={workType} onChange={(e) => setWorkType(e.target.value)} className="mt-1 w-full rounded border bg-white px-2 py-1.5 text-xs">
                    <option value="field">Field Work</option>
                    <option value="meeting">Meeting</option>
                    {isManager && <option value="administrative">Administrative Work</option>}
                  </select>
                </label>
                <label className="text-xs">Territory
                  <select value={territoryId} onChange={(e) => setTerritoryId(e.target.value)} className="mt-1 w-full rounded border bg-white px-2 py-1.5 text-xs">
                    <option value="">Select Territory...</option>
                    {(territories.data ?? []).map((t) => <option key={t.id} value={t.id}>{String(t.area || t.name)}</option>)}
                  </select>
                </label>
                <label className="text-xs">Beat
                  <select value={beatId} onChange={(e) => setBeatId(e.target.value)} className="mt-1 w-full rounded border bg-white px-2 py-1.5 text-xs">
                    <option value="">Select Beat...</option>
                    {(beats.data ?? []).map((b) => <option key={b.id} value={b.id}>{String(b.name)}</option>)}
                  </select>
                </label>
                <label className="text-xs">Doctor
                  <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="mt-1 w-full rounded border bg-white px-2 py-1.5 text-xs">
                    <option value="">Optional Doctor...</option>
                    {(doctors.data ?? []).map((d) => <option key={d.id} value={d.id}>{String(d.name)}</option>)}
                  </select>
                </label>
                <label className="text-xs">Chemist / Retailer
                  <select value={retailerId} onChange={(e) => setRetailerId(e.target.value)} className="mt-1 w-full rounded border bg-white px-2 py-1.5 text-xs">
                    <option value="">Optional Chemist...</option>
                    {(chemists.data ?? []).map((r) => <option key={r.id} value={r.id}>{String(r.name)}</option>)}
                  </select>
                </label>
                <label className="text-xs">Stockist
                  <select value={stockistId} onChange={(e) => setStockistId(e.target.value)} className="mt-1 w-full rounded border bg-white px-2 py-1.5 text-xs">
                    <option value="">Optional Stockist...</option>
                    {(stockists.data ?? []).map((s) => <option key={s.id} value={s.id}>{String(s.name)}</option>)}
                  </select>
                </label>
                <label className="text-xs">Planned Calls<input type="number" min="0" value={plannedCalls} onChange={(e) => setPlannedCalls(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" /></label>
                <label className="text-xs">Planned Visits<input type="number" min="0" value={plannedVisits} onChange={(e) => setPlannedVisits(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" /></label>
                <label className="text-xs sm:col-span-2">Notes<input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Day objective / focus products..." className="mt-1 w-full rounded border px-2 py-1.5 text-xs" /></label>
                <div className="flex items-end gap-2">
                  <Button size="sm" onClick={() => addDay.mutate()} disabled={addDay.isPending}>
                    {editingDayId ? "Update Day" : "+ Add Day to MTP"}
                  </Button>
                  {editingDayId && (
                    <Button size="sm" variant="secondary" type="button" onClick={resetDayForm}>
                      Cancel
                    </Button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b bg-slate-50 text-[11px] uppercase text-slate-500">
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Work Type</th>
                      <th className="p-2.5">Territory / Beat</th>
                      <th className="p-2.5">Doctor / Chemist / Stockist</th>
                      <th className="p-2.5">Targets (Calls / Visits)</th>
                      <th className="p-2.5">Execution</th>
                      <th className="p-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activePlan.days.map((d) => (
                      <tr key={d.id} className="border-b border-slate-100">
                        <td className="p-2.5 font-medium">{d.plan_date}</td>
                        <td className="p-2.5 capitalize">{d.work_type}</td>
                        <td className="p-2.5">{[d.territory_name, d.beat_name].filter(Boolean).join(" / ") || "-"}</td>
                        <td className="p-2.5">{[d.doctor_name, d.retailer_name ? `${d.retailer_id && stockistIdSet.has(d.retailer_id) ? "Stockist: " : "Chemist: "}${d.retailer_name}` : null].filter(Boolean).join(" · ") || "-"}</td>
                        <td className="p-2.5">{d.planned_calls} calls / {d.planned_visits} visits</td>
                        <td className="p-2.5"><Badge tone={STATUS_TONE[d.execution_status] ?? "slate"}>{d.execution_status}</Badge></td>
                        <td className="p-2.5 text-right whitespace-nowrap">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-blue-600"
                            onClick={() => {
                              setEditingDayId(d.id);
                              setPlanDate(d.plan_date);
                              setWorkType(d.work_type);
                              setTerritoryId(d.territory_id || "");
                              setBeatId(d.beat_id || "");
                              setDoctorId(d.doctor_id || "");
                              if (d.retailer_id && stockistIdSet.has(d.retailer_id)) {
                                setStockistId(d.retailer_id);
                                setRetailerId("");
                              } else {
                                setRetailerId(d.retailer_id || "");
                                setStockistId("");
                              }
                              setPlannedCalls(String(d.planned_calls));
                              setPlannedVisits(String(d.planned_visits));
                              setNotes(d.notes || "");
                            }}
                          >
                            <Pencil size={14} />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-rose-600"
                            onClick={() => deleteDay.mutate({ planId: activePlan.id, dayId: d.id })}
                          >
                            <Trash2 size={14} />
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {activePlan.days.length === 0 && (
                      <tr><td colSpan={7} className="p-6 text-center text-slate-500">No days planned yet in this MTP.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Card>
      </div>
      <TourDeviationsPanel planMonth={month} />
    </AppShell>
  );
}
