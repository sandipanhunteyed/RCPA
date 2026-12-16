"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellDot, CheckCheck, CheckCircle2, CircleAlert, Info, Loader2, TriangleAlert } from "lucide-react";
import { api, type Page } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import type { NotificationItem, NotificationUnreadCount } from "@/types/notification";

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

export function NotificationBell() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
  const unread = useQuery({ queryKey: ["notifications", "unread-count"], queryFn: () => api<NotificationUnreadCount>("/notifications/unread-count"), refetchInterval: 30000 });
  const notifications = useQuery({ queryKey: ["notifications", "dropdown"], enabled: open, queryFn: () => api<Page<NotificationItem>>("/notifications?page=1&size=6") });
  const items = notifications.data?.items ?? [];
  const unreadCount = unread.data?.count ?? 0;

  const markRead = useMutation({ mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: "POST" }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["notifications"] }); } });
  const markAll = useMutation({ mutationFn: () => api("/notifications/read-all", { method: "POST" }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["notifications"] }); toast({ title: "All notifications marked as read", tone: "success" }); } });

  const badge = useMemo(() => unreadCount > 99 ? "99+" : unreadCount > 0 ? String(unreadCount) : null, [unreadCount]);

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="secondary"
        className="relative h-8 px-2.5"
        onClick={() => setOpen((current) => !current)}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-haspopup="true"
        aria-expanded={open}
      >
        {unreadCount > 0 ? <BellDot size={15} /> : <Bell size={15} />}
        {badge && <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-black text-white">{badge}</span>}
      </Button>
      {open && (
        <div className="absolute -right-11 top-11 z-50 w-[min(360px,calc(100vw-24px))] rounded-2xl border border-slate-200 bg-white p-3 shadow-soft sm:right-0">
          <div className="mb-2 flex items-center justify-between gap-3 px-1">
            <div>
              <p className="font-black text-brand-900">Notifications</p>
              <p className="text-xs text-slate-500">Unread {unreadCount}</p>
            </div>
            <Button variant="secondary" className="h-8 px-2.5" onClick={() => markAll.mutate()} disabled={!unreadCount || markAll.isPending}><CheckCheck size={15} /> Mark all</Button>
          </div>
          <div className="max-h-[420px] space-y-2 overflow-y-auto">
            {notifications.isLoading && <div className="grid place-items-center py-10 text-slate-500"><Loader2 className="animate-spin" size={18} /></div>}
            {notifications.isError && <div className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-4 text-sm text-rose-700">Could not load notifications.</div>}
            {!notifications.isLoading && !notifications.isError && !items.length && <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">No notifications yet.</div>}
            {items.map((item) => (
              <div key={item.id} className={`rounded-xl border px-3 py-3 ${item.is_read ? "border-slate-100 bg-slate-50/60" : "border-brand-100 bg-white"}`}>
                <div className="flex items-start gap-3">
                  <div className="mt-0.5">{severityIcon(item.severity)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{item.title}</p>
                        <p className="mt-1 text-sm text-slate-600">{item.message}</p>
                      </div>
                      {!item.is_read && <Badge tone="blue">New</Badge>}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span>{relativeTime(item.created_at)}</span>
                      <div className="flex gap-2">
                        {!item.is_read && <button className="font-bold text-brand-700" onClick={() => markRead.mutate(item.id)}>Mark read</button>}
                        {item.action_url && <Link href={item.action_url} className="font-bold text-brand-700" onClick={() => { if (!item.is_read) markRead.mutate(item.id); setOpen(false); }}>Open</Link>}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 px-1 pt-3">
            <Link href="/notifications" className="text-sm font-bold text-brand-700" onClick={() => setOpen(false)}>View all notifications</Link>
            <Link href="/notifications#preferences" className="text-sm font-bold text-slate-600" onClick={() => setOpen(false)}>Preferences</Link>
          </div>
        </div>
      )}
    </div>
  );
}
