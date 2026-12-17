"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { submitWithOfflineSupport } from "@/lib/offlineSync";
import type { Page as PageType } from "@/types/master";

type Doctor = { id: string; name: string };

type MeetingRow = {
  id: string;
  meeting_type: string;
  title: string;
  meeting_date: string;
  start_time?: string | null;
  end_time?: string | null;
  venue?: string | null;
  doctor_name?: string | null;
  user_name?: string | null;
  attendees_count: number;
  expenses_amount: number;
  agenda?: string | null;
  outcome?: string | null;
  status: string;
};

export default function MeetingsPage() {
  const qc = useQueryClient();
  const [meetingType, setMeetingType] = useState("Cycle Meeting");
  const [title, setTitle] = useState("");
  const [meetingDate, setMeetingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("11:30");
  const [venue, setVenue] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [attendeesCount, setAttendeesCount] = useState("5");
  const [expenses, setExpenses] = useState("0");
  const [agenda, setAgenda] = useState("");
  const [outcome, setOutcome] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const doctors = useQuery({ queryKey: ["doctors", "meetings"], queryFn: () => api<PageType<Doctor>>("/doctors?page=1&size=200") });
  const meetings = useQuery({ queryKey: ["meetings"], queryFn: () => api<MeetingRow[]>("/meetings") });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const dId = new URLSearchParams(window.location.search).get("doctor_id");
    if (dId) setDoctorId(dId);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      toast({ title: "Meeting title is required", tone: "error" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitWithOfflineSupport(
        "/meetings",
        {
          meeting_type: meetingType,
          title: title.trim(),
          meeting_date: meetingDate,
          start_time: startTime || null,
          end_time: endTime || null,
          venue: venue.trim() || null,
          doctor_id: doctorId || null,
          attendees_count: Number(attendeesCount || 0),
          expenses_amount: Number(expenses || 0),
          agenda: agenda.trim() || null,
          outcome: outcome.trim() || null,
          status: "completed",
        },
        `Meeting: ${title.trim()}`,
      );
      if (res.synced) {
        toast({ title: "Meeting logged", tone: "success" });
        await qc.invalidateQueries({ queryKey: ["meetings"] });
      } else {
        toast({ title: "Saved offline — will auto-sync when online", tone: "success" });
      }
      setTitle("");
      setVenue("");
      setAgenda("");
      setOutcome("");
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Failed to log meeting", tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    await api(`/meetings/${id}`, { method: "DELETE" });
    toast({ title: "Meeting deleted", tone: "success" });
    await qc.invalidateQueries({ queryKey: ["meetings"] });
  }

  return (
    <AppShell>
      <PageHeader
        title="Meetings (CME / RTM / Team)"
        description="Track CMEs, doctor group meetings, ABM/team review meetings, and stockist meets separately from OPD Camps."
      />

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <Card className="p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
            <Users size={17} className="text-brand-600" /> Log Meeting
          </h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-600">Meeting Type</label>
              <select value={meetingType} onChange={(e) => setMeetingType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <option value="Cycle Meeting">Cycle Meeting</option>
                <option value="Office Meeting">Office Meeting</option>
                <option value="CME">CME</option>
                <option value="Team / ABM Meeting">Team / ABM Meeting</option>
                <option value="RTM">RTM</option>
                <option value="Stockist Meeting">Stockist Meeting</option>
                <option value="Training">Training</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Title *</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Ortho CME — Pain Management" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-slate-600">Date</label>
                <input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Start</label>
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">End</label>
                <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Venue</label>
                <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Hotel / Clinic / Hall" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Lead Doctor (Optional)</label>
                <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm">
                  <option value="">None</option>
                  {(doctors.data?.items ?? []).map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Attendees</label>
                <input type="number" min="0" value={attendeesCount} onChange={(e) => setAttendeesCount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Expense (Rs.)</label>
                <input type="number" min="0" step="0.01" value={expenses} onChange={(e) => setExpenses(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Agenda</label>
              <input value={agenda} onChange={(e) => setAgenda(e.target.value)} placeholder="Topics covered..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Outcome / Action Items</label>
              <textarea rows={2} value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="Commitments & follow-ups..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              <Plus size={15} /> {submitting ? "Saving..." : "Save Meeting"}
            </Button>
          </form>
        </Card>

        <Card className="overflow-hidden p-5">
          <h2 className="mb-4 text-base font-bold text-slate-900">Meetings Log ({meetings.data?.length ?? 0})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Type / Title</th>
                  <th className="py-2 pr-3">Venue</th>
                  <th className="py-2 pr-3">Attendees</th>
                  <th className="py-2 pr-3">Expense</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(meetings.data ?? []).map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-3 text-xs font-semibold text-slate-800">{m.meeting_date}</td>
                    <td className="py-2.5 pr-3">
                      <Badge tone="blue">{m.meeting_type}</Badge>
                      <div className="mt-1 font-semibold text-slate-900">{m.title}</div>
                      {m.outcome && <div className="text-xs text-slate-500">{m.outcome}</div>}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-600">{m.venue || "-"}</td>
                    <td className="py-2.5 pr-3 font-medium">{m.attendees_count}</td>
                    <td className="py-2.5 pr-3 text-xs font-semibold">Rs. {Number(m.expenses_amount || 0).toFixed(2)}</td>
                    <td className="py-2.5 text-right">
                      <button type="button" onClick={() => void handleDelete(m.id)} className="rounded p-1 text-rose-600 hover:bg-rose-50">
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
                {(meetings.data ?? []).length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-500">No meetings logged yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
