"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ClipboardCheck, Clock, MapPin, Receipt, Stethoscope } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";

const todayDate = () => new Date().toLocaleDateString("en-CA");

export default function DcrPage() {
  const [date, setDate] = useState(todayDate());

  const attendance = useQuery({
    queryKey: ["dcr-attendance", date],
    queryFn: () => api<{ items?: Array<Record<string, unknown>> }>(pageUrl("/attendance/my", { start_date: date, end_date: date, size: 20 })),
  });

  const doctorCalls = useQuery({
    queryKey: ["dcr-calls", date],
    queryFn: () => api<Array<Record<string, unknown>>>("/doctor-calls"),
  });

  const visits = useQuery({
    queryKey: ["dcr-visits", date],
    queryFn: () => api<Page<Record<string, unknown>>>(pageUrl("/retailer-visits", { date_from: date, date_to: date, size: 50 })),
  });

  const ta = useQuery({
    queryKey: ["dcr-ta", date],
    queryFn: () => api<Page<Record<string, unknown>>>(pageUrl("/ta-expenses", { size: 50 })),
  });

  const stp = useQuery({
    queryKey: ["dcr-stp", date],
    queryFn: () => api<Array<Record<string, unknown>>>(pageUrl("/tour-plans/stp/today", { target_date: date })),
  });

  const dayCalls = (doctorCalls.data ?? []).filter((c) => String(c.call_date ?? "").startsWith(date));
  const dayVisits = visits.data?.items ?? [];
  const dayAttendance = attendance.data?.items ?? [];
  const dayTa = (ta.data?.items ?? []).filter((t) => String(t.expense_date ?? "").startsWith(date));
  const dayStp = stp.data ?? [];

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">End of Day</p>
            <h1 className="text-2xl font-black tracking-tight text-brand-900">Daily Call Report (DCR)</h1>
            <p className="text-sm text-slate-500">Consolidated daily summary of Attendance, STP, Doctor Calls, Retailer Visits, and TA/Expenses.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-auto shrink-0 rounded border bg-white px-3 py-1.5 text-sm" />
            <Link href="/attendance"><Button variant="secondary" size="sm">Attendance</Button></Link>
            <Link href="/ta-expenses"><Button size="sm">+ Submit TA</Button></Link>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500"><Clock size={14} /> Attendance</div>
            <div className="mt-1 text-2xl font-black text-slate-900">{dayAttendance.length > 0 ? "Punched In" : "Not Punched"}</div>
            <div className="mt-1 text-xs text-slate-500">{dayAttendance.length} record(s) on {date}</div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500"><Stethoscope size={14} /> Doctor Calls</div>
            <div className="mt-1 text-2xl font-black text-slate-900">{dayCalls.length}</div>
            <div className="mt-1 text-xs text-slate-500">Calls logged on {date}</div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500"><MapPin size={14} /> Retailer Visits (RCPA)</div>
            <div className="mt-1 text-2xl font-black text-slate-900">{dayVisits.length}</div>
            <div className="mt-1 text-xs text-slate-500">{dayVisits.filter((v) => v.status === "submitted").length} submitted</div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500"><Receipt size={14} /> TA / Expenses</div>
            <div className="mt-1 text-2xl font-black text-slate-900">{dayTa.length}</div>
            <div className="mt-1 text-xs text-slate-500">Claims submitted for {date}</div>
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 flex items-center gap-2"><ClipboardCheck size={16} /> Planned STP ({dayStp.length})</h2>
              <Link href="/tour-plans"><Button variant="secondary" size="sm">Open Tour Plans</Button></Link>
            </div>
            {dayStp.length === 0 ? (
              <p className="text-sm text-slate-500">No STP rows planned for {date}.</p>
            ) : (
              <div className="space-y-2">
                {dayStp.map((s) => (
                  <div key={String(s.id)} className="flex items-center justify-between rounded border border-slate-100 p-2.5 text-sm">
                    <div>
                      <div className="font-medium">{String(s.territory_name || "Field Work")} {s.beat_name ? `· ${String(s.beat_name)}` : ""}</div>
                      <div className="text-xs text-slate-500">{String(s.doctor_name || "")} {s.retailer_name ? `· ${String(s.retailer_name)}` : ""}</div>
                    </div>
                    <Badge tone={s.execution_status === "completed" ? "green" : "blue"}>{String(s.execution_status)}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 flex items-center gap-2"><MapPin size={16} /> Retailer Visits ({dayVisits.length})</h2>
              <Link href="/retailer-visits/new"><Button variant="secondary" size="sm">+ New Visit</Button></Link>
            </div>
            {dayVisits.length === 0 ? (
              <p className="text-sm text-slate-500">No retailer visits recorded on {date}.</p>
            ) : (
              <div className="space-y-2">
                {dayVisits.map((v) => (
                  <Link key={String(v.id)} href={`/retailer-visits/${v.id}`} className="flex items-center justify-between rounded border border-slate-100 p-2.5 text-sm hover:bg-slate-50">
                    <div>
                      <div className="font-medium">{String(v.retailer_name || v.visit_reference)}</div>
                      <div className="text-xs text-slate-500">{String(v.visit_reference)} · {String(v.territory_name || "")}</div>
                    </div>
                    <Badge tone={v.status === "submitted" ? "green" : "blue"}>{String(v.status)}</Badge>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900 flex items-center gap-2"><Stethoscope size={16} /> Doctor Calls ({dayCalls.length})</h2>
            <Link href="/doctors"><Button variant="secondary" size="sm">Open Doctor Core</Button></Link>
          </div>
          {dayCalls.length === 0 ? (
            <p className="text-sm text-slate-500">No doctor calls logged on {date}.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b text-slate-500">
                    <th className="py-2 pr-3">Doctor</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Products Discussed</th>
                    <th className="py-2 pr-3">POB (Rs.)</th>
                    <th className="py-2">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {dayCalls.map((c) => (
                    <tr key={String(c.id)} className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-medium">{String(c.doctor_name || "-")}</td>
                      <td className="py-2 pr-3 capitalize">{String(c.call_type || "-")}</td>
                      <td className="py-2 pr-3">{String(c.products_discussed || "-")}</td>
                      <td className="py-2 pr-3">₹{String(c.pob_amount ?? 0)}</td>
                      <td className="py-2">{String(c.notes || "-")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
