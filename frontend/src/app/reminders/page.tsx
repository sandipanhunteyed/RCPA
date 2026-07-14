"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CalendarRange, CheckCircle2, Clock3, Pencil, Plus, Search, Trash2, XCircle } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ReminderDrawer } from "@/components/reminders/ReminderDrawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import type { Page } from "@/types/master";
import type { ReminderPayload, ReminderRecord, ReminderSummary } from "@/types/reminder";

const tabConfig = [
  { key: "all", label: "All" },
  { key: "assigned", label: "Assigned to Me" },
  { key: "created", label: "Created by Me" },
  { key: "scheduled", label: "Scheduled" },
  { key: "cancelled", label: "Cancelled" },
  { key: "completed", label: "Completed" },
] as const;

function toneForPriority(priority: ReminderRecord["priority"]) {
  if (priority === "urgent") return "red" as const;
  if (priority === "high") return "amber" as const;
  if (priority === "low") return "slate" as const;
  return "blue" as const;
}

function toneForStatus(status: ReminderRecord["status"]) {
  if (status === "completed") return "green" as const;
  if (status === "cancelled") return "red" as const;
  if (status === "expired") return "slate" as const;
  if (status === "scheduled") return "blue" as const;
  return "amber" as const;
}

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value)).replace(",", "");
}

export default function RemindersPage() {
  const qc = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<(typeof tabConfig)[number]["key"]>("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<ReminderRecord>();
  const [deleteTarget, setDeleteTarget] = useState<ReminderRecord>();

  const params = useMemo(() => ({
    size: 50,
    search,
    assigned_to_me: tab === "assigned" ? true : undefined,
    created_by_me: tab === "created" ? true : undefined,
    status: tab === "scheduled" || tab === "cancelled" || tab === "completed" ? tab : undefined,
  }), [search, tab]);

  const reminders = useQuery({
    queryKey: ["reminders", params],
    queryFn: () => api<Page<ReminderRecord>>(pageUrl("/reminders", params)),
  });
  const summary = useQuery({
    queryKey: ["reminders-summary"],
    queryFn: () => api<ReminderSummary>("/reminders/summary"),
  });

  const createMutation = useMutation({
    mutationFn: (payload: ReminderPayload) => api<ReminderRecord>("/reminders", { method: "POST", body: JSON.stringify(payload) }),
    onSuccess: () => {
      setDrawerOpen(false);
      setEditing(undefined);
      qc.invalidateQueries({ queryKey: ["reminders"] });
      qc.invalidateQueries({ queryKey: ["reminders-summary"] });
      toast({ title: "Reminder saved", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save reminder", description: error instanceof Error ? error.message : "Please review the reminder details.", tone: "error" }),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: ReminderPayload) => api<ReminderRecord>(`/reminders/${editing?.id}`, { method: "PATCH", body: JSON.stringify(payload) }),
    onSuccess: () => {
      setDrawerOpen(false);
      setEditing(undefined);
      qc.invalidateQueries({ queryKey: ["reminders"] });
      qc.invalidateQueries({ queryKey: ["reminders-summary"] });
      toast({ title: "Reminder updated", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not update reminder", description: error instanceof Error ? error.message : "Please review the reminder details.", tone: "error" }),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => api<ReminderRecord>(`/reminders/${id}/cancel`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reminders"] });
      qc.invalidateQueries({ queryKey: ["reminders-summary"] });
      toast({ title: "Reminder cancelled", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not cancel reminder", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/reminders/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reminders"] });
      qc.invalidateQueries({ queryKey: ["reminders-summary"] });
      toast({ title: "Reminder deleted", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not delete reminder", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const cards = [
    { label: "Due Today", value: summary.data?.due_today ?? 0, icon: Clock3 },
    { label: "Upcoming", value: summary.data?.upcoming ?? 0, icon: CalendarRange },
    { label: "Overdue", value: summary.data?.overdue ?? 0, icon: BellRing },
    { label: "Completed", value: summary.data?.completed ?? 0, icon: CheckCircle2 },
    { label: "Scheduled", value: summary.data?.scheduled ?? 0, icon: CalendarRange },
    { label: "Cancelled", value: summary.data?.cancelled ?? 0, icon: XCircle },
  ];

  const canCreate = Boolean(user?.permissions?.includes("reminders.create") || user?.role === "super_admin");
  const canDelete = Boolean(user?.permissions?.includes("reminders.delete") || user?.permissions?.includes("reminders.manage") || user?.role === "super_admin");

  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><BellRing size={14} /> Task reminders</div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Reminders</h2>
          <p className="muted-copy">Schedule business reminders for teams, roles, and territories without mixing them into the notification feed.</p>
        </div>
        {canCreate && <Button onClick={() => { setEditing(undefined); setDrawerOpen(true); }}><Plus size={16} /> Add Reminder</Button>}
      </div>

      <div className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-6">
        {cards.map((card) => {
          const Icon = card.icon;
          return <Card key={card.label} className="p-4"><div className="flex items-start justify-between"><div><p className="text-xs font-black uppercase tracking-wide text-slate-400">{card.label}</p><p className="mt-1 text-2xl font-black text-brand-900">{card.value}</p></div><div className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon size={18} /></div></div></Card>;
        })}
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {tabConfig.map((item) => <button key={item.key} onClick={() => setTab(item.key)} className={`rounded-xl px-3 py-2 text-sm font-bold ${tab === item.key ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}>{item.label}</button>)}
          </div>
          <label className="relative min-w-[280px] normal-case tracking-normal"><Search className="absolute left-3 top-2.5 text-slate-400" size={16} /><input className="pl-9" placeholder="Search title, description, creator or audience" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
              <tr>
                <th className="p-4">Title</th>
                <th className="p-4">Category</th>
                <th className="p-4">Priority</th>
                <th className="p-4">Due</th>
                <th className="p-4">Recurrence</th>
                <th className="p-4">Audience</th>
                <th className="p-4">Created By</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(reminders.data?.items ?? []).map((item) => (
                <tr key={item.id} className="border-t border-slate-100 hover:bg-brand-50/40">
                  <td className="p-4"><p className="font-black text-slate-900">{item.title}</p><p className="mt-1 text-xs text-slate-500 line-clamp-2">{item.description || "No description"}</p></td>
                  <td className="p-4 text-slate-600">{item.category.replaceAll("_", " ")}</td>
                  <td className="p-4"><Badge tone={toneForPriority(item.priority)}>{item.priority}</Badge></td>
                  <td className="p-4 text-slate-600">{formatDateTime(item.due_at)}</td>
                  <td className="p-4 text-slate-600">{item.recurrence_rule || "One time"}</td>
                  <td className="p-4"><p className="font-semibold text-slate-800">{item.audience_summary.label}</p><p className="text-xs text-slate-500">{item.delivery_channels.join(", ")}</p></td>
                  <td className="p-4 text-slate-600">{item.created_by_name || "-"}</td>
                  <td className="p-4"><Badge tone={toneForStatus(item.status)}>{item.status}</Badge></td>
                  <td className="p-4"><div className="flex justify-end gap-2">{canCreate && <Button variant="secondary" onClick={() => { setEditing(item); setDrawerOpen(true); }}><Pencil size={15} /> Edit</Button>}{item.status !== "cancelled" && <Button variant="secondary" onClick={() => cancelMutation.mutate(item.id)}><XCircle size={15} /> Cancel</Button>}{canDelete && <Button variant="secondary" onClick={() => setDeleteTarget(item)}><Trash2 size={15} /> Delete</Button>}</div></td>
                </tr>
              ))}
              {!(reminders.data?.items?.length) && <tr><td colSpan={9} className="p-12 text-center text-slate-500">No reminders match the current filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <ReminderDrawer
        open={drawerOpen}
        reminder={editing}
        onClose={() => { setDrawerOpen(false); setEditing(undefined); }}
        onSave={(payload) => editing ? updateMutation.mutate(payload) : createMutation.mutate(payload)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete reminder?"
        description="The reminder will be soft deleted and removed from active workflows. Historical audit records stay intact."
        confirmLabel="Delete"
        tone="danger"
        onCancel={() => setDeleteTarget(undefined)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
          setDeleteTarget(undefined);
        }}
      />
    </AppShell>
  );
}
