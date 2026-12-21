"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap, Pencil, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { submitWithOfflineSupport } from "@/lib/offlineSync";

type TrainingRow = {
  id: string;
  meeting_type: string;
  title: string;
  meeting_date: string;
  start_time?: string | null;
  end_time?: string | null;
  venue?: string | null;
  attendees_count: number;
  expenses_amount: number;
  agenda?: string | null;
  outcome?: string | null;
  status: string;
};

export default function TrainingPage() {
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [trainingDate, setTrainingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("13:00");
  const [venue, setVenue] = useState("");
  const [attendeesCount, setAttendeesCount] = useState("10");
  const [expenses, setExpenses] = useState("0");
  const [agenda, setAgenda] = useState("");
  const [outcome, setOutcome] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const trainingsQ = useQuery({
    queryKey: ["meetings", "training"],
    queryFn: async () => {
      const all = await api<TrainingRow[]>("/meetings");
      return all.filter((m) => m.meeting_type === "Training");
    },
  });

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setVenue("");
    setAgenda("");
    setOutcome("");
    setAttendeesCount("10");
    setExpenses("0");
  }

  function startEdit(row: TrainingRow) {
    setEditingId(row.id);
    setTitle(row.title);
    setTrainingDate(row.meeting_date);
    setStartTime(row.start_time || "10:00");
    setEndTime(row.end_time || "13:00");
    setVenue(row.venue || "");
    setAttendeesCount(String(row.attendees_count ?? 0));
    setExpenses(String(row.expenses_amount ?? 0));
    setAgenda(row.agenda || "");
    setOutcome(row.outcome || "");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      toast({ title: "Training title is required", tone: "error" });
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        meeting_type: "Training",
        title: title.trim(),
        meeting_date: trainingDate,
        start_time: startTime || null,
        end_time: endTime || null,
        venue: venue.trim() || null,
        attendees_count: Number(attendeesCount || 0),
        expenses_amount: Number(expenses || 0),
        agenda: agenda.trim() || null,
        outcome: outcome.trim() || null,
        status: "completed",
      };
      if (editingId) {
        await api(`/meetings/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast({ title: "Training updated", tone: "success" });
        await qc.invalidateQueries({ queryKey: ["meetings"] });
      } else {
        const res = await submitWithOfflineSupport("/meetings", payload, `Training: ${title.trim()}`);
        if (res.synced) {
          toast({ title: "Training logged", tone: "success" });
          await qc.invalidateQueries({ queryKey: ["meetings"] });
        } else {
          toast({ title: "Saved offline — will auto-sync when online", tone: "success" });
        }
      }
      resetForm();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Failed to save training", tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    await api(`/meetings/${id}`, { method: "DELETE" });
    if (editingId === id) resetForm();
    toast({ title: "Training deleted", tone: "success" });
    await qc.invalidateQueries({ queryKey: ["meetings"] });
  }

  return (
    <AppShell>
      <PageHeader
        title="Training"
        description="Track product training, field induction, and skill-building sessions separately from Meetings."
      />

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <Card className="p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
            <GraduationCap size={17} className="text-brand-600" /> {editingId ? "Edit Training" : "Log Training"}
          </h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-600">Training Topic / Title *</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Doremax Product Detailing Training" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-slate-600">Date</label>
                <input type="date" value={trainingDate} onChange={(e) => setTrainingDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm" />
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
            <div>
              <label className="text-xs font-semibold text-slate-600">Venue / Location</label>
              <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Regional Office / Online" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Participants</label>
                <input type="number" min="0" value={attendeesCount} onChange={(e) => setAttendeesCount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Expense (Rs.)</label>
                <input type="number" min="0" step="0.01" value={expenses} onChange={(e) => setExpenses(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Training Modules / Topics</label>
              <input value={agenda} onChange={(e) => setAgenda(e.target.value)} placeholder="Topics covered..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Outcome / Assessment</label>
              <textarea rows={2} value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="Key takeaways & follow-up..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={submitting}>
                <Plus size={15} /> {submitting ? "Saving..." : editingId ? "Update Training" : "Save Training"}
              </Button>
              {editingId && (
                <Button type="button" variant="secondary" onClick={resetForm}>
                  Cancel
                </Button>
              )}
            </div>
          </form>
        </Card>

        <Card className="overflow-hidden p-5">
          <h2 className="mb-4 text-base font-bold text-slate-900">Training Log ({trainingsQ.data?.length ?? 0})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Topic / Title</th>
                  <th className="py-2 pr-3">Venue</th>
                  <th className="py-2 pr-3">Participants</th>
                  <th className="py-2 pr-3">Expense</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(trainingsQ.data ?? []).map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 pr-3 text-xs font-semibold text-slate-800">{t.meeting_date}</td>
                    <td className="py-2.5 pr-3">
                      <Badge tone="blue">Training</Badge>
                      <div className="mt-1 font-semibold text-slate-900">{t.title}</div>
                      {t.outcome && <div className="text-xs text-slate-500">{t.outcome}</div>}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-600">{t.venue || "-"}</td>
                    <td className="py-2.5 pr-3 font-medium">{t.attendees_count}</td>
                    <td className="py-2.5 pr-3 text-xs font-semibold">Rs. {Number(t.expenses_amount || 0).toFixed(2)}</td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => startEdit(t)} className="rounded p-1 text-brand-600 hover:bg-brand-50" aria-label="Edit Training">
                          <Pencil size={15} />
                        </button>
                        <button type="button" onClick={() => void handleDelete(t.id)} className="rounded p-1 text-rose-600 hover:bg-rose-50" aria-label="Delete Training">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {(trainingsQ.data ?? []).length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-500">No training sessions logged yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
