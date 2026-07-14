"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, CopyPlus, History, Send, Users, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import { toast } from "@/components/ui/toast";
import { useAuthStore } from "@/stores/authStore";
import type { Page } from "@/types/master";
import type { ReminderAudit, ReminderDeliveryLog, ReminderRecipient, ReminderRecord } from "@/types/reminder";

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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
      <h3 className="text-sm font-black uppercase tracking-wide text-slate-500">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function DetailGrid({ items }: { items: Array<{ label: string; value: React.ReactNode }> }) {
  return <div className="grid gap-3 md:grid-cols-2">{items.map((item) => <div key={item.label}><p className="text-xs font-black uppercase tracking-wide text-slate-400">{item.label}</p><div className="mt-1 text-sm text-slate-700">{item.value || "-"}</div></div>)}</div>;
}

export function ReminderDetailContent({ reminderId, onEdit, onClose, embedded = false }: { reminderId: string; onEdit?: (item: ReminderRecord) => void; onClose?: () => void; embedded?: boolean }) {
  const qc = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const reminder = useQuery({ queryKey: ["reminder", reminderId], queryFn: () => api<ReminderRecord>(`/reminders/${reminderId}`) });
  const recipients = useQuery({ queryKey: ["reminder-recipients", reminderId], queryFn: () => api<Page<ReminderRecipient>>(`/reminders/${reminderId}/recipients`), enabled: Boolean(reminderId) });
  const logs = useQuery({ queryKey: ["reminder-logs", reminderId], queryFn: () => api<Page<ReminderDeliveryLog>>(`/reminders/${reminderId}/delivery-logs`), enabled: Boolean(reminderId) });
  const audit = useQuery({ queryKey: ["reminder-audit", reminderId], queryFn: () => api<Page<ReminderAudit>>(`/reminders/${reminderId}/audit`), enabled: Boolean(reminderId) });

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["reminders"] });
    qc.invalidateQueries({ queryKey: ["reminders-summary"] });
    qc.invalidateQueries({ queryKey: ["reminder", reminderId] });
    qc.invalidateQueries({ queryKey: ["reminder-recipients", reminderId] });
    qc.invalidateQueries({ queryKey: ["reminder-logs", reminderId] });
    qc.invalidateQueries({ queryKey: ["reminder-audit", reminderId] });
  };

  const acknowledgeMutation = useMutation({ mutationFn: () => api<ReminderRecord>(`/reminders/${reminderId}/acknowledge`, { method: "POST" }), onSuccess: () => { refreshAll(); toast({ title: "Reminder acknowledged", tone: "success" }); }, onError: (error) => toast({ title: "Could not acknowledge reminder", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }) });
  const completeMutation = useMutation({ mutationFn: () => api<ReminderRecord>(`/reminders/${reminderId}/complete`, { method: "POST" }), onSuccess: () => { refreshAll(); toast({ title: "Reminder completed", tone: "success" }); }, onError: (error) => toast({ title: "Could not complete reminder", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }) });
  const reopenMutation = useMutation({ mutationFn: () => api<ReminderRecord>(`/reminders/${reminderId}/reopen`, { method: "POST" }), onSuccess: () => { refreshAll(); toast({ title: "Reminder reopened", tone: "success" }); }, onError: (error) => toast({ title: "Could not reopen reminder", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }) });
  const duplicateMutation = useMutation({ mutationFn: () => api<ReminderRecord>(`/reminders/${reminderId}/duplicate`, { method: "POST" }), onSuccess: (data) => { refreshAll(); toast({ title: "Reminder duplicated", description: data.title, tone: "success" }); }, onError: (error) => toast({ title: "Could not duplicate reminder", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }) });

  const item = reminder.data;
  const canEdit = Boolean(user?.permissions?.includes("reminders.edit") || user?.permissions?.includes("reminders.manage") || user?.role === "super_admin");
  const canAcknowledge = Boolean(user?.permissions?.includes("reminders.acknowledge") || user?.role === "super_admin");
  const canComplete = Boolean(user?.permissions?.includes("reminders.complete") || user?.role === "super_admin");

  if (reminder.isLoading) return <Card className="p-6 text-sm text-slate-500">Loading reminder details...</Card>;
  if (!item) return <Card className="p-6 text-sm text-slate-500">Reminder details are unavailable.</Card>;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={item.priority === "urgent" ? "red" : item.priority === "high" ? "amber" : item.priority === "low" ? "slate" : "blue"}>{item.priority}</Badge>
            <Badge tone={item.status === "completed" ? "green" : item.status === "cancelled" ? "red" : item.status === "expired" ? "slate" : item.status === "scheduled" ? "blue" : "amber"}>{item.status}</Badge>
            {item.requires_acknowledgement && <Badge tone="blue">Acknowledgement required</Badge>}
          </div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">{item.title}</h2>
          <p className="mt-2 text-sm text-slate-500">{item.description || "No description was provided for this reminder."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {item.action_url && item.action_url !== `/reminders/${item.id}` && <Link href={item.action_url}><Button variant="secondary"><ArrowRight size={15} /> Open action</Button></Link>}
          {canEdit && onEdit && <Button variant="secondary" onClick={() => onEdit(item)}><History size={15} /> Edit</Button>}
          {canEdit && <Button variant="secondary" onClick={() => duplicateMutation.mutate()}><CopyPlus size={15} /> Duplicate</Button>}
          {canAcknowledge && item.my_delivery_status !== "acknowledged" && item.my_delivery_status !== "completed" && <Button variant="secondary" onClick={() => acknowledgeMutation.mutate()}><Send size={15} /> Acknowledge</Button>}
          {canComplete && item.my_delivery_status !== "completed" && <Button onClick={() => completeMutation.mutate()}><CheckCircle2 size={15} /> Complete</Button>}
          {(item.status === "cancelled" || item.status === "completed" || item.status === "expired") && canEdit && <Button variant="secondary" onClick={() => reopenMutation.mutate()}>Reopen</Button>}
          {onClose && <Button variant="ghost" onClick={onClose}><X size={16} /></Button>}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Section title="Schedule">
          <DetailGrid items={[
            { label: "Category", value: item.category.replaceAll("_", " ") },
            { label: "Due", value: formatDateTime(item.due_at) },
            { label: "Start", value: formatDateTime(item.start_at) },
            { label: "Recurrence", value: item.recurrence_rule || "One time" },
            { label: "Created by", value: item.created_by_name },
            { label: "Timezone", value: item.timezone },
          ]} />
        </Section>
        <Section title="Audience & Delivery">
          <DetailGrid items={[
            { label: "Audience", value: item.audience_summary.label },
            { label: "Channels", value: item.delivery_channels.join(", ") || "-" },
            { label: "Assigned", value: item.recipient_progress.total },
            { label: "Delivered", value: item.recipient_progress.delivered },
            { label: "Acknowledged", value: item.recipient_progress.acknowledged },
            { label: "Completed", value: item.recipient_progress.completed },
          ]} />
        </Section>
        <Section title="System">
          <DetailGrid items={[
            { label: "Created", value: formatDateTime(item.created_at) },
            { label: "Updated", value: formatDateTime(item.updated_at) },
            { label: "Cancelled", value: formatDateTime(item.cancelled_at) },
            { label: "Completed at", value: formatDateTime(item.completed_at) },
            { label: "Reminder ID", value: <span className="font-mono text-xs">{item.id}</span> },
            { label: "My status", value: item.my_delivery_status || "Not assigned" },
          ]} />
        </Section>
      </div>

      <Section title="Recipients">
        <div className="mb-3 flex items-center justify-between"><p className="text-sm text-slate-500">Assigned users and their current delivery/completion state.</p><div className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-black text-brand-700 shadow-sm"><Users size={14} /> {recipients.data?.total ?? 0} recipients</div></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 pr-4">User</th><th className="pb-2 pr-4">Role</th><th className="pb-2 pr-4">Territory</th><th className="pb-2 pr-4">Delivery</th><th className="pb-2 pr-4">Delivered</th><th className="pb-2 pr-4">Acknowledged</th><th className="pb-2 pr-4">Completed</th></tr></thead>
            <tbody>{(recipients.data?.items ?? []).map((row) => <tr key={row.id} className="border-t border-slate-100"><td className="py-3 pr-4"><p className="font-semibold text-slate-800">{row.user_name}</p><p className="text-xs text-slate-500">{row.user_email || row.user_phone || "-"}</p></td><td className="py-3 pr-4 text-slate-600">{row.role_name || "-"}</td><td className="py-3 pr-4 text-slate-600">{row.territory_name || "-"}</td><td className="py-3 pr-4"><Badge tone={row.delivery_status === "completed" ? "green" : row.delivery_status === "acknowledged" ? "blue" : row.delivery_status === "failed" ? "red" : row.delivery_status === "delivered" ? "amber" : "slate"}>{row.delivery_status}</Badge></td><td className="py-3 pr-4 text-slate-600">{formatDateTime(row.delivered_at)}</td><td className="py-3 pr-4 text-slate-600">{formatDateTime(row.acknowledged_at)}</td><td className="py-3 pr-4 text-slate-600">{formatDateTime(row.completed_at)}</td></tr>)}</tbody>
          </table>
        </div>
      </Section>

      <Section title="Delivery Logs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-2 pr-4">Recipient</th><th className="pb-2 pr-4">Scheduled</th><th className="pb-2 pr-4">Status</th><th className="pb-2 pr-4">Attempts</th><th className="pb-2 pr-4">Sent</th><th className="pb-2 pr-4">Error</th></tr></thead>
            <tbody>{(logs.data?.items ?? []).map((row) => <tr key={row.id} className="border-t border-slate-100"><td className="py-3 pr-4"><p className="font-semibold text-slate-800">{row.recipient_name}</p><p className="text-xs text-slate-500">{row.recipient_email || "-"}</p></td><td className="py-3 pr-4 text-slate-600">{formatDateTime(row.scheduled_for)}</td><td className="py-3 pr-4"><Badge tone={row.status === "delivered" ? "green" : row.status === "failed" ? "red" : "amber"}>{row.status}</Badge></td><td className="py-3 pr-4 text-slate-600">{row.attempts}</td><td className="py-3 pr-4 text-slate-600">{formatDateTime(row.sent_at)}</td><td className="py-3 pr-4 text-slate-600">{row.last_error || "-"}</td></tr>)}</tbody>
          </table>
        </div>
      </Section>

      <Section title="Activity Timeline">
        <div className="space-y-3">{(audit.data?.items ?? []).map((row) => <div key={row.id} className="rounded-xl border border-slate-100 bg-white p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-black text-brand-900">{row.action.replaceAll("_", " ")}</p><p className="text-xs text-slate-500">{row.actor_name || "System"}</p></div><p className="text-xs text-slate-400">{formatDateTime(row.created_at)}</p></div>{(row.after || row.before) && <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{JSON.stringify({ before: row.before, after: row.after }, null, 2)}</pre>}</div>)}{!(audit.data?.items?.length) && <p className="text-sm text-slate-500">No reminder audit entries yet.</p>}</div>
      </Section>
    </div>
  );
}

export function ReminderDetailDrawer({ reminderId, open, onClose, onEdit }: { reminderId?: string; open: boolean; onClose: () => void; onEdit?: (item: ReminderRecord) => void }) {
  if (!open || !reminderId) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-5xl overflow-y-auto bg-white shadow-soft">
        <div className="sticky top-0 z-10 border-b border-slate-100 bg-white/95 p-5 backdrop-blur">
          <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-wide text-slate-400">Reminder detail</p><h2 className="mt-1 text-xl font-black text-brand-900">Reminder workspace</h2></div><Button variant="ghost" onClick={onClose}><X size={18} /></Button></div>
        </div>
        <div className="p-5"><ReminderDetailContent reminderId={reminderId} onEdit={onEdit} onClose={onClose} /></div>
      </aside>
    </div>
  );
}
