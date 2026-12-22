"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Eye, Filter, RefreshCw, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, downloadBinary, pageUrl } from "@/lib/api";
import type { AuditLogDetail, AuditLogPage, AuditLogSummary } from "@/types/audit";
import type { MasterRecord } from "@/types/master";

type AuditFilters = {
  search: string;
  module: string;
  action: string;
  status: string;
  actor_user_id: string;
  entity_id: string;
  date_from: string;
  date_to: string;
  actor_email: string;
  ip_address: string;
  request_id: string;
};

const defaultFilters: AuditFilters = {
  search: "",
  module: "",
  action: "",
  status: "",
  actor_user_id: "",
  entity_id: "",
  date_from: "",
  date_to: "",
  actor_email: "",
  ip_address: "",
  request_id: "",
};

const moduleLabels: Record<string, string> = {
  navigation: "Navigation & Clicks",
  authentication: "Authentication",
  users: "Users & Employees",
  roles: "Roles & Permissions",
  masters: "Masters",
  tour_plans: "Tour Plans (MTP/STP)",
  visits: "Field Visits & Meetings",
  camps: "OPD Camps",
  brf: "Doctor BRF",
  ta_expenses: "TA / Expenses",
  billing: "Party Billing",
  inventory: "Inventory & Stock",
  targets: "MR Targets",
  campaigns: "Campaigns & QR",
  orders: "Orders",
  survey: "Survey",
  templates: "Templates",
  reminders: "Reminders",
  reports: "Reports",
  notifications: "Notifications",
  security: "Security",
  system: "System",
};

const actionLabels: Record<string, string> = {
  "auth.login": "Login",
  "auth.login_failed": "Login Failed",
  "auth.logout": "Logout",
  "auth.logout_all": "Logout All Devices",
  "auth.refresh_rotated": "Refresh Rotated",
  "auth.session_revoked": "Session Revoked",
  "user.created": "User Created",
  "user.updated": "User Updated",
  "user.deleted": "User Deleted",
  "user.activated": "User Activated",
  "user.deactivated": "User Deactivated",
  "user.password_reset": "Password Reset",
  "role.permissions_updated": "Permissions Updated",
};

const formatDateTime = (value?: string | null) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(parsed);
};

const shortId = (value?: string | null) => {
  if (!value) return "-";
  return value.length > 12 ? `${value.slice(0, 8)}...` : value;
};

const titleCase = (value?: string | null) => {
  if (!value) return "-";
  return value.replaceAll(".", " ").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const humanModule = (value?: string | null) => moduleLabels[value || ""] ?? titleCase(value);
const humanAction = (value?: string | null) => actionLabels[value || ""] ?? titleCase(value);
const statusTone = (value: string): "green" | "red" | "amber" | "slate" => value === "success" ? "green" : value === "failed" ? "red" : value === "denied" ? "amber" : "slate";

const buildQuery = (filters: AuditFilters, page: number, excludeRefresh: boolean, size = 25) => pageUrl("/audit-logs", {
  page,
  size,
  sort: "-occurred_at",
  exclude_refresh: excludeRefresh ? "true" : undefined,
  search: filters.search || undefined,
  module: filters.module || undefined,
  action: filters.action || undefined,
  status: filters.status || undefined,
  actor_user_id: filters.actor_user_id || undefined,
  entity_id: filters.entity_id || undefined,
  actor_email: filters.actor_email || undefined,
  date_from: filters.date_from || undefined,
  date_to: filters.date_to || undefined,
  ip_address: filters.ip_address || undefined,
  request_id: filters.request_id || undefined,
});

function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return <button onClick={onClear} className="inline-flex items-center gap-1 rounded-full border border-brand-100 bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">{label}<X size={12} /></button>;
}

function DetailDrawer({ audit, onClose }: { audit?: AuditLogDetail; onClose: () => void }) {
  if (!audit) return null;
  const changedEntries = audit.changed_fields && !Array.isArray(audit.changed_fields) ? Object.entries(audit.changed_fields) : [];
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-3xl overflow-y-auto bg-white shadow-soft">
        <div className="border-b border-slate-100 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-brand-900">Audit Event Detail</h2>
              <p className="muted-copy mt-1">Immutable backend trail with request context and safe before/after values.</p>
            </div>
            <Button variant="ghost" onClick={onClose}><X size={16} /></Button>
          </div>
        </div>
        <div className="space-y-5 p-5">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Time</p><p className="mt-2 font-bold text-brand-900">{formatDateTime(audit.occurred_at)}</p></Card>
            <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">User</p><p className="mt-2 font-bold text-brand-900">{audit.actor_name || "System"}</p><p className="text-xs text-slate-500">{audit.actor_email || "-"}</p></Card>
            <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Role</p><p className="mt-2 font-bold text-brand-900">{audit.actor_role || "-"}</p></Card>
            <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Status</p><div className="mt-2"><Badge tone={statusTone(audit.status)}>{audit.status}</Badge></div></Card>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-4"><h3 className="font-black text-brand-900">Action</h3><dl className="mt-4 space-y-3 text-sm"><div><dt className="text-xs font-black uppercase text-slate-400">Module</dt><dd className="mt-1 font-semibold text-slate-700">{humanModule(audit.module)}</dd></div><div><dt className="text-xs font-black uppercase text-slate-400">Action</dt><dd className="mt-1 font-semibold text-slate-700">{humanAction(audit.action)}</dd></div><div><dt className="text-xs font-black uppercase text-slate-400">Description</dt><dd className="mt-1 text-slate-600">{audit.description || "-"}</dd></div><div><dt className="text-xs font-black uppercase text-slate-400">Record</dt><dd className="mt-1 font-semibold text-slate-700">{audit.entity_label || audit.entity_type || "-"}<span className="ml-2 text-xs text-slate-400">{audit.entity_type || "-"} - {shortId(audit.entity_id)}</span></dd></div></dl></Card>
            <Card className="p-4"><h3 className="font-black text-brand-900">Request Context</h3><dl className="mt-4 space-y-3 text-sm"><div><dt className="text-xs font-black uppercase text-slate-400">IP Address</dt><dd className="mt-1 text-slate-700">{audit.ip_address || "-"}</dd></div><div><dt className="text-xs font-black uppercase text-slate-400">Route</dt><dd className="mt-1 text-slate-700">{audit.route || "-"}</dd></div><div><dt className="text-xs font-black uppercase text-slate-400">HTTP Method</dt><dd className="mt-1 text-slate-700">{audit.http_method || "-"}</dd></div><div><dt className="text-xs font-black uppercase text-slate-400">Request ID</dt><dd className="mt-1 break-all text-slate-700">{audit.request_id || "-"}</dd></div><div><dt className="text-xs font-black uppercase text-slate-400">Session ID</dt><dd className="mt-1 break-all text-slate-700">{audit.session_id || "-"}</dd></div><div><dt className="text-xs font-black uppercase text-slate-400">User Agent</dt><dd className="mt-1 text-slate-700">{audit.user_agent || "-"}</dd></div></dl></Card>
          </div>
          <Card className="p-4">
            <h3 className="font-black text-brand-900">Changed Fields</h3>
            {changedEntries.length ? <div className="mt-4 overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-xs uppercase tracking-wide text-slate-400"><tr><th className="py-2 pr-4">Field</th><th className="py-2 pr-4">Before</th><th className="py-2 pr-4">After</th></tr></thead><tbody>{changedEntries.map(([field, value]) => { const pair = typeof value === "object" && value && !Array.isArray(value) ? value as { before?: unknown; after?: unknown } : { before: undefined, after: value }; return <tr key={field} className="border-t border-slate-100 align-top"><td className="py-3 pr-4 font-bold text-slate-900">{titleCase(field)}</td><td className="py-3 pr-4 text-rose-600">{typeof pair.before === "object" ? JSON.stringify(pair.before) : String(pair.before ?? "-")}</td><td className="py-3 pr-4 text-emerald-700">{typeof pair.after === "object" ? JSON.stringify(pair.after) : String(pair.after ?? "-")}</td></tr>; })}</tbody></table></div> : <p className="mt-3 text-sm text-slate-500">No field-level diff was recorded for this event.</p>}
          </Card>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-4"><h3 className="font-black text-brand-900">Before Values</h3><pre className="mt-3 overflow-x-auto rounded-2xl bg-slate-50 p-4 text-xs text-slate-700">{JSON.stringify(audit.before_data ?? {}, null, 2)}</pre></Card>
            <Card className="p-4"><h3 className="font-black text-brand-900">After Values</h3><pre className="mt-3 overflow-x-auto rounded-2xl bg-slate-50 p-4 text-xs text-slate-700">{JSON.stringify(audit.after_data ?? {}, null, 2)}</pre></Card>
          </div>
          <Card className="p-4"><h3 className="font-black text-brand-900">Metadata</h3><pre className="mt-3 overflow-x-auto rounded-2xl bg-slate-50 p-4 text-xs text-slate-700">{JSON.stringify(audit.metadata ?? {}, null, 2)}</pre></Card>
          {audit.error_message ? <Card className="border border-rose-100 bg-rose-50 p-4"><h3 className="font-black text-rose-700">Error</h3><p className="mt-2 text-sm text-rose-700">{audit.error_message}</p></Card> : null}
        </div>
      </aside>
    </div>
  );
}

export function AuditLogsWorkspace({
  canExport,
  actorUserId,
  entityId,
  users,
  onUserActivity,
}: {
  canExport: boolean;
  actorUserId?: string;
  entityId?: string;
  users: MasterRecord[];
  onUserActivity: (userId: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [excludeRefresh, setExcludeRefresh] = useState(true);
  const [filters, setFilters] = useState<AuditFilters>({ ...defaultFilters, actor_user_id: actorUserId ?? "", entity_id: entityId ?? "" });
  const [selectedAuditId, setSelectedAuditId] = useState<string>();

  useEffect(() => {
    setFilters((current) => ({ ...current, actor_user_id: actorUserId ?? "", entity_id: entityId ?? "" }));
    setPage(1);
  }, [actorUserId, entityId]);

  const summary = useQuery({ queryKey: ["audit-summary"], queryFn: () => api<AuditLogSummary>("/audit-logs/summary") });
  const logs = useQuery({ queryKey: ["audit-logs", filters, page, excludeRefresh], queryFn: () => api<AuditLogPage>(buildQuery(filters, page, excludeRefresh)) });
  const detail = useQuery({ queryKey: ["audit-log-detail", selectedAuditId], enabled: !!selectedAuditId, queryFn: () => api<AuditLogDetail>(`/audit-logs/${selectedAuditId}`) });

  const items = logs.data?.items ?? [];
  const moduleOptions = useMemo(() => Array.from(new Set([...Object.keys(moduleLabels), ...items.map((item) => item.module).filter(Boolean)])).sort(), [items]);
  const actionOptions = useMemo(() => Array.from(new Set(items.map((item) => item.action).filter(Boolean))).sort(), [items]);
  const userNameById = Object.fromEntries(users.map((item) => [item.id, item.name]));
  const chips = [filters.search ? ["search", `Search: ${filters.search}`] : null, filters.module ? ["module", `Module: ${humanModule(filters.module)}`] : null, filters.action ? ["action", `Action: ${humanAction(filters.action)}`] : null, filters.status ? ["status", `Status: ${filters.status}`] : null, filters.actor_user_id ? ["actor_user_id", `User: ${userNameById[filters.actor_user_id] || "Selected user"}`] : null, filters.entity_id ? ["entity_id", `Record: ${shortId(filters.entity_id)}`] : null, filters.date_from ? ["date_from", `From: ${filters.date_from}`] : null, filters.date_to ? ["date_to", `To: ${filters.date_to}`] : null].filter(Boolean) as [keyof AuditFilters, string][];

  const updateFilter = (key: keyof AuditFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const clearAll = () => {
    setFilters(defaultFilters);
    setPage(1);
  };

  const exportLogs = async (format: "csv" | "xlsx") => {
    await downloadBinary(`/audit-logs/export.${format}`, `audit-logs.${format}`, {
      search: filters.search || undefined,
      module: filters.module || undefined,
      action: filters.action || undefined,
      status: filters.status || undefined,
      actor_user_id: filters.actor_user_id || undefined,
      actor_email: filters.actor_email || undefined,
      date_from: filters.date_from || undefined,
      date_to: filters.date_to || undefined,
      ip_address: filters.ip_address || undefined,
      request_id: filters.request_id || undefined,
      sort: "-occurred_at",
    });
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Activity Today</p><p className="mt-2 text-2xl font-black text-brand-900">{summary.data?.today ?? 0}</p></Card>
        <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Failed Actions</p><p className="mt-2 text-2xl font-black text-rose-600">{summary.data?.failed_today ?? 0}</p></Card>
        <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Security Events</p><p className="mt-2 text-2xl font-black text-amber-600">{summary.data?.security_events_today ?? 0}</p></Card>
        <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Active Users</p><p className="mt-2 text-2xl font-black text-brand-900">{summary.data?.active_users_today ?? 0}</p></Card>
        <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Imports / Exports</p><p className="mt-2 text-2xl font-black text-brand-900">{`${summary.data?.imports_today ?? 0} / ${summary.data?.exports_today ?? 0}`}</p></Card>
      </div>
      <Card className="p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between"><div><h2 className="section-title">Audit Logs</h2><p className="muted-copy mt-1">Immutable backend audit trail for authentication, users, permissions, survey work, reminders, reports, and more.</p></div><div className="flex flex-wrap gap-2">{canExport ? <Button variant="secondary" onClick={() => exportLogs("csv")}><Download size={15} /> Export CSV</Button> : null}{canExport ? <Button variant="secondary" onClick={() => exportLogs("xlsx")}><Download size={15} /> Export XLSX</Button> : null}<Button variant="secondary" onClick={() => { summary.refetch(); logs.refetch(); }}><RefreshCw size={15} /> Refresh</Button></div></div>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5"><label className="xl:col-span-2"><span className="mb-1 block text-xs font-black uppercase text-slate-400">Search</span><div className="relative"><Search className="absolute left-3 top-2.5 text-slate-400" size={16} /><input className="pl-9" placeholder="User, module, record, request ID, IP" value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} /></div></label><label><span className="mb-1 block text-xs font-black uppercase text-slate-400">Module</span><select value={filters.module} onChange={(event) => updateFilter("module", event.target.value)}><option value="">All modules</option>{moduleOptions.map((item) => <option key={item} value={item}>{humanModule(item)}</option>)}</select></label><label><span className="mb-1 block text-xs font-black uppercase text-slate-400">Action</span><select value={filters.action} onChange={(event) => updateFilter("action", event.target.value)}><option value="">All actions</option>{actionOptions.map((item) => <option key={item} value={item}>{humanAction(item)}</option>)}</select></label><label><span className="mb-1 block text-xs font-black uppercase text-slate-400">Status</span><select value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}><option value="">All status</option><option value="success">Success</option><option value="failed">Failed</option><option value="denied">Denied</option></select></label></div>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-5"><label><span className="mb-1 block text-xs font-black uppercase text-slate-400">User</span><select value={filters.actor_user_id} onChange={(event) => updateFilter("actor_user_id", event.target.value)}><option value="">All users</option>{users.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label><span className="mb-1 block text-xs font-black uppercase text-slate-400">Date From</span><input type="date" value={filters.date_from} onChange={(event) => updateFilter("date_from", event.target.value)} /></label><label><span className="mb-1 block text-xs font-black uppercase text-slate-400">Date To</span><input type="date" value={filters.date_to} onChange={(event) => updateFilter("date_to", event.target.value)} /></label><div className="flex flex-wrap items-end gap-2 xl:col-span-2"><label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"><input type="checkbox" checked={excludeRefresh} onChange={(e) => { setExcludeRefresh(e.target.checked); setPage(1); }} /> Hide Token Refresh Noise</label><Button variant="secondary" onClick={() => setShowMoreFilters((current) => !current)}><Filter size={15} /> {showMoreFilters ? "Hide More Filters" : "More Filters"}</Button>{chips.length ? <Button variant="ghost" onClick={clearAll}>Clear All</Button> : null}</div></div>
        {showMoreFilters ? <div className="mt-3 grid gap-3 md:grid-cols-3"><label><span className="mb-1 block text-xs font-black uppercase text-slate-400">Actor Email</span><input value={filters.actor_email} onChange={(event) => updateFilter("actor_email", event.target.value)} placeholder="Filter by email" /></label><label><span className="mb-1 block text-xs font-black uppercase text-slate-400">IP Address</span><input value={filters.ip_address} onChange={(event) => updateFilter("ip_address", event.target.value)} placeholder="Filter by IP" /></label><label><span className="mb-1 block text-xs font-black uppercase text-slate-400">Request ID</span><input value={filters.request_id} onChange={(event) => updateFilter("request_id", event.target.value)} placeholder="Filter by request ID" /></label></div> : null}
        {chips.length ? <div className="mt-4 flex flex-wrap gap-2">{chips.map(([key, label]) => <FilterChip key={key} label={label} onClear={() => updateFilter(key, "")} />)}</div> : null}
      </Card>
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 p-4"><div className="flex items-center justify-between gap-3"><div><h2 className="section-title">Audit Events</h2><p className="muted-copy mt-1">Showing {items.length} of {logs.data?.total ?? 0} events.</p></div><Badge tone="slate">Page {logs.data?.page ?? 1} / {logs.data?.pages || 1}</Badge></div></div>
        {logs.isLoading ? <div className="p-6 text-sm text-slate-500">Loading audit activity...</div> : null}
        {logs.isError ? <div className="p-6 text-sm text-rose-600">Unable to load audit logs right now.</div> : null}
        {!logs.isLoading && !logs.isError ? <div className="overflow-x-auto"><table className="w-full min-w-[1180px] text-sm"><thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm"><tr><th className="p-4">Time</th><th className="p-4">User</th><th className="p-4">Role</th><th className="p-4">Module</th><th className="p-4">Action</th><th className="p-4">Record</th><th className="p-4">Status</th><th className="p-4">IP Address</th><th className="p-4 text-right">Details</th></tr></thead><tbody>{items.length ? items.map((item) => <tr key={item.id} className="border-t border-slate-100 hover:bg-brand-50/40"><td className="p-4 whitespace-nowrap text-slate-600">{formatDateTime(item.occurred_at)}</td><td className="p-4"><button className="text-left" onClick={() => item.actor_user_id && onUserActivity(item.actor_user_id)}><p className="font-black text-slate-900 hover:text-brand-700">{item.actor_name || "System"}</p><p className="text-xs text-slate-500">{item.actor_email || "-"}</p></button></td><td className="p-4 text-slate-600">{item.actor_role || "-"}</td><td className="p-4"><Badge tone="slate">{humanModule(item.module)}</Badge></td><td className="p-4"><p className="font-semibold text-slate-700">{humanAction(item.action)}</p>{item.description ? <p className="mt-0.5 max-w-xs truncate text-xs text-slate-500" title={item.description}>{item.description}</p> : null}</td><td className="p-4"><p className="font-semibold text-slate-800">{item.entity_label || item.entity_type || "-"}</p><p className="text-xs text-slate-500">{item.entity_type || "-"} - {shortId(item.entity_id)}</p></td><td className="p-4"><Badge tone={statusTone(item.status)}>{item.status}</Badge></td><td className="p-4 text-slate-600">{item.ip_address || "-"}</td><td className="p-4"><div className="flex justify-end"><Button variant="secondary" onClick={() => setSelectedAuditId(item.id)}><Eye size={15} /> View</Button></div></td></tr>) : <tr><td className="p-8 text-center text-sm text-slate-500" colSpan={9}>No audit logs found for the current filter.</td></tr>}</tbody></table></div> : null}
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 p-4"><p className="text-sm text-slate-500">Server-side filters stay active while you work inside this tab.</p><div className="flex gap-2"><Button variant="secondary" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</Button><Button variant="secondary" disabled={page >= (logs.data?.pages || 1)} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div>
      </Card>
      <DetailDrawer audit={detail.data} onClose={() => setSelectedAuditId(undefined)} />
    </div>
  );
}
