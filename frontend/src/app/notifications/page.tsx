"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, CheckCircle2, CircleAlert, Info, TriangleAlert } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, pageUrl, type Page } from "@/lib/api";
import type { NotificationItem, NotificationPreferences } from "@/types/notification";

const tabs = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "field", label: "Field & Orders" },
  { key: "reminders", label: "Reminders & Leave" },
  { key: "survey", label: "Survey" },
  { key: "security", label: "Security" },
  { key: "imports", label: "Imports" },
] as const;

function relativeTime(value: string) {
  const date = new Date(value).getTime();
  const diffMinutes = Math.round((date - Date.now()) / 60000);
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const abs = Math.abs(diffMinutes);
  if (abs < 60) return formatter.format(diffMinutes, "minute");
  const hours = Math.round(diffMinutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  const days = Math.round(hours / 24);
  return formatter.format(days, "day");
}

function severityIcon(severity: NotificationItem["severity"]) {
  if (severity === "success") return <CheckCircle2 size={16} className="text-emerald-600" />;
  if (severity === "warning") return <TriangleAlert size={16} className="text-amber-600" />;
  if (severity === "error") return <CircleAlert size={16} className="text-rose-600" />;
  return <Info size={16} className="text-sky-600" />;
}

function typeFilter(tab: (typeof tabs)[number]["key"]) {
  if (tab === "field") return ["retailer_visit_submitted", "doctor_practice_location_added", "doctor_practice_schedule_added", "order_created", "master_request_submitted", "master_request_approved", "master_request_rejected"];
  if (tab === "reminders") return ["reminder_due", "reminder_overdue", "reminder_assigned", "leave_requested", "leave_approved", "leave_rejected"];
  if (tab === "survey") return ["survey_submitted"];
  if (tab === "security") return ["user_created", "password_reset", "role_changed", "permission_changed"];
  if (tab === "imports") return ["import_completed", "import_failed"];
  return [];
}

export default function NotificationsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<(typeof tabs)[number]["key"]>("all");
  const [page, setPage] = useState(1);
  const size = 12;
  const typeKeys = typeFilter(tab);

  const notifications = useQuery({
    queryKey: ["notifications", "page", tab, page],
    queryFn: async () => {
      if (typeKeys.length <= 1) {
        return api<Page<NotificationItem>>(pageUrl("/notifications", { page, size, is_read: tab === "unread" ? false : undefined, type: typeKeys[0] }));
      }
      const results = await Promise.all(typeKeys.map((type) => api<Page<NotificationItem>>(pageUrl("/notifications", { page: 1, size: 100, type }))));
      const merged = results.flatMap((result) => result.items).sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
      const filtered = tab === "unread" ? merged.filter((item) => !item.is_read) : merged;
      return { items: filtered.slice((page - 1) * size, page * size), total: filtered.length, page, size };
    }
  });

  const preferences = useQuery({ queryKey: ["notification-preferences"], queryFn: () => api<NotificationPreferences>("/notification-preferences") });

  const markRead = useMutation({ mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: "POST" }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["notifications"] }); } });
  const markAll = useMutation({ mutationFn: () => api("/notifications/read-all", { method: "POST" }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["notifications"] }); toast({ title: "All notifications marked as read", tone: "success" }); } });
  const remove = useMutation({ mutationFn: (id: string) => api(`/notifications/${id}`, { method: "DELETE" }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["notifications"] }); toast({ title: "Notification removed", tone: "success" }); } });
  const savePreferences = useMutation({ mutationFn: (values: Partial<NotificationPreferences>) => api("/notification-preferences", { method: "PUT", body: JSON.stringify(values) }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["notification-preferences"] }); toast({ title: "Notification preferences saved", tone: "success" }); } });

  const rows = notifications.data?.items ?? [];
  const total = notifications.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const pref = preferences.data;

  const preferenceFields = useMemo(() => [
    { key: "in_app_enabled", label: "In-app notifications" },
    { key: "email_enabled", label: "Email notifications" },
    { key: "push_enabled", label: "Push notifications" },
    { key: "survey_submitted", label: "Survey submitted" },
    { key: "reminders", label: "Reminders" },
    { key: "imports", label: "Import results" },
    { key: "user_security", label: "Security alerts" },
  ] as const, []);

  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-brand-900">Notifications</h2>
          <p className="muted-copy">Track survey submissions, security alerts, and import results in one place.</p>
        </div>
        <Button variant="secondary" onClick={() => markAll.mutate()}><CheckCheck size={16} /> Mark all read</Button>
      </div>

      <Card className="mb-5 p-3"><div className="flex flex-wrap gap-2">{tabs.map((item) => <button key={item.key} onClick={() => { setTab(item.key); setPage(1); }} className={`rounded-xl px-4 py-2 text-sm font-bold ${tab === item.key ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}>{item.label}</button>)}</div></Card>

      <div className="grid gap-5 xl:grid-cols-[1.6fr_0.9fr]">
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 p-4"><h3 className="section-title">Inbox</h3><p className="muted-copy mt-1">Showing {rows.length} of {total} notifications.</p></div>
          <div className="divide-y divide-slate-100">
            {notifications.isLoading && <div className="p-6 text-sm text-slate-500">Loading notifications...</div>}
            {notifications.isError && <div className="p-6 text-sm text-rose-600">Could not load notifications right now. Please try again.</div>}
            {!notifications.isLoading && !notifications.isError && !rows.length && <div className="p-10 text-center text-sm text-slate-500">No notifications found for this filter.</div>}
            {rows.map((item) => (
              <div key={item.id} className={`p-4 ${item.is_read ? "bg-white" : "bg-brand-50/40"}`}>
                <div className="flex items-start gap-3">
                  <div className="mt-0.5">{severityIcon(item.severity)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-black text-slate-900">{item.title}</p>
                      {!item.is_read && <Badge tone="blue">Unread</Badge>}
                      <Badge tone={item.severity === "error" ? "red" : item.severity === "warning" ? "amber" : item.severity === "success" ? "green" : "blue"}>{item.type.replaceAll("_", " ")}</Badge>
                    </div>
                    <p className="mt-2 text-sm text-slate-600">{item.message}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span>{relativeTime(item.created_at)}</span>
                      {!item.is_read && <button className="font-bold text-brand-700" onClick={() => markRead.mutate(item.id)}>Mark read</button>}
                      {item.action_url && <Link href={item.action_url} className="font-bold text-brand-700">Open</Link>}
                      <button className="font-bold text-rose-700" onClick={() => remove.mutate(item.id)}>Delete</button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 p-4 text-sm text-slate-500">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2"><Button variant="secondary" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button><Button variant="secondary" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>Next</Button></div>
          </div>
        </Card>

        <Card id="preferences" className="p-4">
          <h3 className="section-title">Notification Preferences</h3>
          <p className="muted-copy mt-1">Choose which updates should appear in-app now and which channels can be enabled later.</p>
          {preferences.isError && <p className="mt-3 text-sm text-rose-600">Could not load your preferences right now.</p>}
          <div className="mt-4 space-y-3">
            {preferenceFields.map((field) => (
              <label key={field.key} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-3 text-sm font-bold normal-case tracking-normal text-slate-700">
                <span>{field.label}</span>
                <input
                  type="checkbox"
                  className="size-5"
                  checked={Boolean(pref?.[field.key])}
                  onChange={(event) => pref && savePreferences.mutate({ ...pref, [field.key]: event.target.checked })}
                  disabled={!pref}
                />
              </label>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
