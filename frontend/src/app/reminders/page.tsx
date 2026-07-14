"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CalendarRange, CheckCircle2, Clock3, CopyPlus, Download, Eye, Pencil, Search, Trash2, Users, XCircle } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ReminderDetailDrawer } from "@/components/reminders/ReminderDetailDrawer";
import { ReminderDrawer } from "@/components/reminders/ReminderDrawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { api, downloadReminderExport, pageUrl } from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import type { Page } from "@/types/master";
import type { ReminderPayload, ReminderRecord, ReminderSummary } from "@/types/reminder";

const tabConfig = [
  { key: "all", label: "All" },
  { key: "assigned", label: "Assigned to Me" },
  { key: "created", label: "Created by Me" },
  { key: "due_today", label: "Due Today" },
  { key: "upcoming", label: "Upcoming" },
  { key: "overdue", label: "Overdue" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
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
  const [detailId, setDetailId] = useState<string>();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const params = useMemo(() => ({
    size: 200,
    search,
    assigned_to_me: tab === "assigned" ? true : undefined,
    created_by_me: tab === "created" ? true : undefined,
    status: tab === "completed" || tab === "cancelled" ? tab : undefined,
    overdue: tab === "overdue" ? true : undefined,
  }), [search, tab]);

  const reminders = useQuery({ queryKey: ["reminders", params], queryFn: () => api<Page<ReminderRecord>>(pageUrl("/reminders", params)) });
  const summary = useQuery({ queryKey: ["reminders-summary"], queryFn: () => api<ReminderSummary>("/reminders/summary") });

  const createMutation = useMutation({ mutationFn: (payload: ReminderPayload) => api<ReminderRecord>("/reminders", { method: "POST", body: JSON.stringify(payload) }), onSuccess: () => { setDrawerOpen(false); setEditing(undefined); qc.invalidateQueries({ queryKey: ["reminders"] }); qc.invalidateQueries({ queryKey: ["reminders-summary"] }); toast({ title: "Reminder saved", tone: "success" }); }, onError: (error) => toast({ title: "Could not save reminder", description: error instanceof Error ? error.message : "Please review the reminder details.", tone: "error" }) });
  const updateMutation = useMutation({ mutationFn: (payload: ReminderPayload) => api<ReminderRecord>(`/reminders/${editing?.id}`, { method: "PATCH", body: JSON.stringify(payload) }), onSuccess: () => { setDrawerOpen(false); setEditing(undefined); qc.invalidateQueries({ queryKey: ["reminders"] }); qc.invalidateQueries({ queryKey: ["reminders-summary"] }); toast({ title: "Reminder updated", tone: "success" }); }, onError: (error) => toast({ title: "Could not update reminder", description: error instanceof Error ? error.message : "Please review the reminder details.", tone: "error" }) });
  const cancelMutation = useMutation({ mutationFn: (id: string) => api<ReminderRecord>(`/reminders/${id}/cancel`, { method: "POST" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["reminders"] }); qc.invalidateQueries({ queryKey: ["reminders-summary"] }); toast({ title: "Reminder cancelled", tone: "success" }); }, onError: (error) => toast({ title: "Could not cancel reminder", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }) });
  const duplicateMutation = useMutation({ mutationFn: (id: string) => api<ReminderRecord>(`/reminders/${id}/duplicate`, { method: "POST" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["reminders"] }); qc.invalidateQueries({ queryKey: ["reminders-summary"] }); toast({ title: "Reminder duplicated", tone: "success" }); }, onError: (error) => toast({ title: "Could not duplicate reminder", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }) });
  const deleteMutation = useMutation({ mutationFn: (id: string) => api(`/reminders/${id}`, { method: "DELETE" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["reminders"] }); qc.invalidateQueries({ queryKey: ["reminders-summary"] }); toast({ title: "Reminder deleted", tone: "success" }); }, onError: (error) => toast({ title: "Could not delete reminder", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }) });
  const bulkCancelMutation = useMutation({ mutationFn: (ids: string[]) => api<{ processed: number; skipped: number }>("/reminders/bulk-cancel", { method: "POST", body: JSON.stringify({ ids }) }), onSuccess: (result) => { setSelectedIds([]); qc.invalidateQueries({ queryKey: ["reminders"] }); qc.invalidateQueries({ queryKey: ["reminders-summary"] }); toast({ title: "Bulk cancel complete", description: `${result.processed} reminders updated, ${result.skipped} skipped.`, tone: "success" }); }, onError: (error) => toast({ title: "Bulk cancel failed", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }) });
  const bulkDeleteMutation = useMutation({ mutationFn: (ids: string[]) => api<{ processed: number; skipped: number }>("/reminders/bulk-delete", { method: "POST", body: JSON.stringify({ ids }) }), onSuccess: (result) => { setSelectedIds([]); qc.invalidateQueries({ queryKey: ["reminders"] }); qc.invalidateQueries({ queryKey: ["reminders-summary"] }); toast({ title: "Bulk delete complete", description: `${result.processed} reminders deleted, ${result.skipped} skipped.`, tone: "success" }); }, onError: (error) => toast({ title: "Bulk delete failed", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }) });

  const cards = [
    { label: "Due Today", value: summary.data?.due_today ?? 0, icon: Clock3 },
    { label: "Upcoming", value: summary.data?.upcoming ?? 0, icon: CalendarRange },
    { label: "Overdue", value: summary.data?.overdue ?? 0, icon: BellRing },
    { label: "Completed", value: summary.data?.completed ?? 0, icon: CheckCircle2 },
    { label: "Scheduled", value: summary.data?.scheduled ?? 0, icon: CalendarRange },
    { label: "Cancelled", value: summary.data?.cancelled ?? 0, icon: XCircle },
  ];

  const allItems = reminders.data?.items ?? [];
  const items = useMemo(() => {
    const now = new Date();
    const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    if (tab === "due_today") return allItems.filter((item) => new Date(item.due_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === today && item.status !== "completed" && item.status !== "cancelled");
    if (tab === "upcoming") return allItems.filter((item) => new Date(item.due_at) > now && item.status !== "completed" && item.status !== "cancelled");
    return allItems;
  }, [allItems, tab]);

  const visibleIds = items.map((item) => item.id);
  const selectedVisible = visibleIds.filter((id) => selectedIds.includes(id));
  if (selectAllRef.current) selectAllRef.current.indeterminate = selectedVisible.length > 0 && selectedVisible.length < visibleIds.length;

  const canCreate = Boolean(user?.permissions?.includes("reminders.create") || user?.role === "super_admin");
  const canDelete = Boolean(user?.permissions?.includes("reminders.delete") || user?.permissions?.includes("reminders.manage") || user?.role === "super_admin");
  const canEdit = Boolean(user?.permissions?.includes("reminders.edit") || user?.permissions?.includes("reminders.manage") || user?.role === "super_admin");
  const canExport = Boolean(user?.permissions?.includes("reminders.export") || user?.permissions?.includes("reminders.manage") || user?.role === "super_admin");

  const toggleAll = () => setSelectedIds((current) => selectedVisible.length === visibleIds.length ? current.filter((id) => !visibleIds.includes(id)) : Array.from(new Set([...current, ...visibleIds])));
  const toggleOne = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);

  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><BellRing size={14} /> Task reminders</div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Reminders</h2>
          <p className="muted-copy">Schedule, track, and close reminder workflows for teams, roles, and territories from one workspace.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExport && <Button variant="secondary" onClick={() => downloadReminderExport({ search, status: tab === "completed" || tab === "cancelled" ? tab : undefined, overdue: tab === "overdue" ? "true" : undefined })}><Download size={16} /> Export CSV</Button>}
          {canCreate && <Button onClick={() => { setEditing(undefined); setDrawerOpen(true); }}><Pencil size={16} /> Add Reminder</Button>}
        </div>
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
            {tabConfig.map((item) => <button key={item.key} onClick={() => { setTab(item.key); setSelectedIds([]); }} className={`rounded-xl px-3 py-2 text-sm font-bold ${tab === item.key ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}>{item.label}</button>)}
          </div>
          <label className="relative min-w-[280px] normal-case tracking-normal"><Search className="absolute left-3 top-2.5 text-slate-400" size={16} /><input className="pl-9" placeholder="Search title, description, creator or audience" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 text-sm">
          <span className="rounded-full bg-white px-3 py-1 font-bold text-slate-600 shadow-sm">{items.length} reminders</span>
          <span className="rounded-full bg-white px-3 py-1 font-bold text-slate-600 shadow-sm">{selectedIds.length} selected</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => bulkCancelMutation.mutate(selectedIds)} disabled={!selectedIds.length}>Bulk Cancel</Button>
            <Button variant="secondary" onClick={() => bulkDeleteMutation.mutate(selectedIds)} disabled={!selectedIds.length || !canDelete}>Bulk Delete</Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
              <tr>
                <th className="p-4"><input ref={selectAllRef} type="checkbox" checked={visibleIds.length > 0 && selectedVisible.length === visibleIds.length} onChange={toggleAll} /></th>
                <th className="p-4">Title</th>
                <th className="p-4">Category</th>
                <th className="p-4">Priority</th>
                <th className="p-4">Due</th>
                <th className="p-4">Recurrence</th>
                <th className="p-4">Audience</th>
                <th className="p-4">Created By</th>
                <th className="p-4">Ack</th>
                <th className="p-4">Done</th>
                <th className="p-4">Delivery</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-slate-100 hover:bg-brand-50/40">
                  <td className="p-4 align-top"><input type="checkbox" checked={selectedIds.includes(item.id)} onChange={() => toggleOne(item.id)} /></td>
                  <td className="p-4 align-top"><button className="text-left" onClick={() => setDetailId(item.id)}><p className="font-black text-slate-900 hover:text-brand-700">{item.title}</p><p className="mt-1 text-xs text-slate-500 line-clamp-2">{item.description || "No description"}</p></button></td>
                  <td className="p-4 align-top text-slate-600">{item.category.replaceAll("_", " ")}</td>
                  <td className="p-4 align-top"><Badge tone={toneForPriority(item.priority)}>{item.priority}</Badge></td>
                  <td className="p-4 align-top text-slate-600">{formatDateTime(item.due_at)}</td>
                  <td className="p-4 align-top text-slate-600">{item.recurrence_rule || "One time"}</td>
                  <td className="p-4 align-top"><button className="text-left" onClick={() => setDetailId(item.id)}><p className="font-semibold text-slate-800 hover:text-brand-700">{item.audience_summary.label}</p><p className="text-xs text-slate-500">{item.recipient_progress.total} assigned</p></button></td>
                  <td className="p-4 align-top text-slate-600">{item.created_by_name || "-"}</td>
                  <td className="p-4 align-top text-slate-600">{item.recipient_progress.acknowledged} / {item.recipient_progress.total}</td>
                  <td className="p-4 align-top text-slate-600">{item.recipient_progress.completed} / {item.recipient_progress.total}</td>
                  <td className="p-4 align-top text-slate-600">{item.recipient_progress.delivered} delivered{item.recipient_progress.failed ? `, ${item.recipient_progress.failed} failed` : ""}</td>
                  <td className="p-4 align-top"><Badge tone={toneForStatus(item.status)}>{item.status}</Badge></td>
                  <td className="p-4 align-top"><div className="flex flex-wrap justify-end gap-2"><Link href={`/reminders/${item.id}`}><Button variant="secondary"><Eye size={15} /> View</Button></Link>{canEdit && <Button variant="secondary" onClick={() => { setEditing(item); setDrawerOpen(true); }}><Pencil size={15} /> Edit</Button>}{canEdit && <Button variant="secondary" onClick={() => duplicateMutation.mutate(item.id)}><CopyPlus size={15} /> Duplicate</Button>}{item.status !== "cancelled" && canEdit && <Button variant="secondary" onClick={() => cancelMutation.mutate(item.id)}><XCircle size={15} /> Cancel</Button>}{canDelete && <Button variant="secondary" onClick={() => setDeleteTarget(item)}><Trash2 size={15} /> Delete</Button>}</div></td>
                </tr>
              ))}
              {!items.length && <tr><td colSpan={13} className="p-12 text-center text-slate-500">No reminders match the current filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <ReminderDrawer open={drawerOpen} reminder={editing} onClose={() => { setDrawerOpen(false); setEditing(undefined); }} onSave={(payload) => editing ? updateMutation.mutate(payload) : createMutation.mutate(payload)} />
      <ReminderDetailDrawer reminderId={detailId} open={Boolean(detailId)} onClose={() => setDetailId(undefined)} onEdit={(item) => { setEditing(item); setDrawerOpen(true); }} />

      <ConfirmDialog open={Boolean(deleteTarget)} title="Delete reminder?" description="The reminder will be soft deleted and removed from active workflows. Historical audit records stay intact." confirmLabel="Delete" tone="danger" onCancel={() => setDeleteTarget(undefined)} onConfirm={() => { if (deleteTarget) deleteMutation.mutate(deleteTarget.id); setDeleteTarget(undefined); }} />
    </AppShell>
  );
}
