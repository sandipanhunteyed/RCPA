"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ChevronDown, ChevronRight, GitFork, ListTree, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PhoneActions } from "@/components/ui/PhoneActions";
import { api, pageUrl } from "@/lib/api";
import { workforceApi } from "@/services/workforceApi";
import type { MasterRecord, Page } from "@/types/master";
import type { EmployeeRecord, HierarchyNode, WorkforceMasterRecord } from "@/types/workforce";

function titleCase(value?: string | null) {
  if (!value) return "-";
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDateTime(value?: string | null) {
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
}

function flattenIds(nodes: HierarchyNode[]) {
  const ids: string[] = [];
  const visit = (items: HierarchyNode[]) => {
    items.forEach((item) => {
      ids.push(item.user_id);
      if (item.children.length) visit(item.children);
    });
  };
  visit(nodes);
  return ids;
}

function hasNode(nodes: HierarchyNode[], userId: string) {
  return flattenIds(nodes).includes(userId);
}

function nodeTerritory(node: HierarchyNode) {
  return [node.territory_name, node.zone_name].filter(Boolean).join(" • ") || "Unassigned";
}

function employeeTerritory(employee?: EmployeeRecord | null) {
  return [employee?.territory_name, employee?.zone_name, employee?.region_name].filter(Boolean).join(" • ") || "Unassigned";
}

const LEVEL_STYLES = [
  { border: "border-t-4 border-t-indigo-500", badge: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300" },
  { border: "border-t-4 border-t-sky-500", badge: "bg-sky-50 text-sky-700" },
  { border: "border-t-4 border-t-emerald-500", badge: "bg-emerald-50 text-emerald-700" },
  { border: "border-t-4 border-t-violet-500", badge: "bg-violet-50 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300" },
];

function HierarchyFlowNode({
  node,
  expanded,
  selectedId,
  onToggle,
  onSelect,
  level = 0,
}: {
  node: HierarchyNode;
  expanded: Set<string>;
  selectedId?: string;
  onToggle: (userId: string) => void;
  onSelect: (userId: string) => void;
  level?: number;
}) {
  const isExpanded = expanded.has(node.user_id);
  const isSelected = selectedId === node.user_id;
  const hasChildren = node.children.length > 0;
  const style = LEVEL_STYLES[Math.min(level, LEVEL_STYLES.length - 1)];

  return (
    <div className="flex flex-col items-center">
      <div
        className={`relative w-52 rounded-xl border bg-white p-3 text-left shadow-sm transition hover:shadow-md dark:bg-slate-100 ${style.border} ${
          isSelected ? "ring-2 ring-indigo-500 border-indigo-300 bg-indigo-50/30 dark:bg-indigo-500/15" : "border-slate-200 dark:border-slate-300"
        }`}
      >
        <button type="button" onClick={() => onSelect(node.user_id)} className="w-full text-left">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate text-sm font-bold text-slate-900">{node.full_name}</p>
            <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${node.account_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
              {node.account_active ? "Active" : "Inactive"}
            </span>
          </div>
          <p className="mt-1 truncate text-xs font-medium text-slate-600">
            {node.designation_name || node.role_name || "Employee"}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">{nodeTerritory(node)}</p>
          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
            <span className={`rounded-md px-1.5 py-0.5 font-semibold ${style.badge}`}>
              {node.direct_report_count} direct · {node.total_descendant_count} team
            </span>
            {node.employee_code ? <span className="font-mono text-slate-400">{node.employee_code}</span> : null}
          </div>
        </button>
        {hasChildren && (
          <button
            type="button"
            onClick={() => onToggle(node.user_id)}
            title={isExpanded ? "Collapse team" : "Expand team"}
            className="absolute -bottom-3 left-1/2 z-10 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-300 dark:bg-slate-100"
          >
            {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
        )}
      </div>

      {isExpanded && hasChildren && (
        <div className="flex flex-col items-center">
          <div className="h-6 w-0.5 bg-slate-300" />
          <div className="relative flex items-start justify-center gap-5">
            {node.children.map((child, idx) => (
              <div key={child.user_id} className="relative flex flex-col items-center pt-5">
                <div className="absolute top-0 left-1/2 h-5 w-0.5 -translate-x-1/2 bg-slate-300" />
                {node.children.length > 1 && (
                  <div
                    className={`absolute top-0 h-0.5 bg-slate-300 ${
                      idx === 0
                        ? "left-1/2 right-0"
                        : idx === node.children.length - 1
                          ? "left-0 right-1/2"
                          : "left-0 right-0"
                    }`}
                  />
                )}
                <HierarchyFlowNode
                  node={child}
                  expanded={expanded}
                  selectedId={selectedId}
                  onToggle={onToggle}
                  onSelect={onSelect}
                  level={level + 1}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function HierarchyTreeNode({
  node,
  expanded,
  selectedId,
  onToggle,
  onSelect,
  level = 0,
}: {
  node: HierarchyNode;
  expanded: Set<string>;
  selectedId?: string;
  onToggle: (userId: string) => void;
  onSelect: (userId: string) => void;
  level?: number;
}) {
  const isExpanded = expanded.has(node.user_id);
  const isSelected = selectedId === node.user_id;
  const hasChildren = node.children.length > 0;

  return (
    <div>
      <div
        className={`flex items-center gap-3 rounded-xl border px-3 py-3 transition ${
          isSelected ? "border-brand-200 bg-brand-50" : "border-slate-100 bg-white hover:bg-slate-50"
        }`}
      >
        <button
          type="button"
          onClick={() => hasChildren && onToggle(node.user_id)}
          className="grid size-7 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500"
          disabled={!hasChildren}
        >
          {hasChildren ? (isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />) : <span className="text-xs">•</span>}
        </button>
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onSelect(node.user_id)}>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-slate-900">{node.full_name}</p>
            {node.employee_code ? <span className="text-xs font-semibold text-slate-500">{node.employee_code}</span> : null}
            <Badge tone={node.account_active ? "green" : "slate"}>{node.account_active ? "Active" : "Inactive"}</Badge>
            {node.warning ? <Badge tone="amber">Warning</Badge> : null}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {[node.role_name, node.designation_name, nodeTerritory(node)].filter(Boolean).join(" • ")}
          </p>
        </button>
        <div className="text-right text-xs text-slate-500">
          <p>{node.direct_report_count} direct</p>
          <p>{node.total_descendant_count} total</p>
        </div>
      </div>
      {isExpanded && hasChildren ? (
        <div className="mt-2 ml-5 space-y-2 border-l-2 border-brand-200 pl-3">
          {node.children.map((child) => (
            <HierarchyTreeNode
              key={child.user_id}
              node={child}
              expanded={expanded}
              selectedId={selectedId}
              onToggle={onToggle}
              onSelect={onSelect}
              level={level + 1}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function HierarchyWorkspace({
  initialUserId,
  canEdit,
  canAssignManager,
  canAssignTerritory,
  onUserActivity,
  onEditEmployee,
  onAssignManager,
  onAssignTerritory,
  onViewAssignments,
}: {
  initialUserId?: string;
  canEdit: boolean;
  canAssignManager: boolean;
  canAssignTerritory: boolean;
  onUserActivity: (userId: string) => void;
  onEditEmployee: (employee: EmployeeRecord) => void;
  onAssignManager: (employee: EmployeeRecord) => void;
  onAssignTerritory: (employee: EmployeeRecord) => void;
  onViewAssignments: (employee: EmployeeRecord) => void;
}) {
  const [filters, setFilters] = useState<Record<string, string | boolean | undefined>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selectedUserId, setSelectedUserId] = useState(initialUserId);
  const [viewMode, setViewMode] = useState<"flowchart" | "list">("flowchart");
  const hierarchy = useQuery({
    queryKey: ["workforce-hierarchy", filters],
    queryFn: () => workforceApi.getHierarchy(filters),
  });
  const divisions = useQuery({
    queryKey: ["divisions", "hierarchy"],
    queryFn: () => workforceApi.listDivisions(),
  });
  const designations = useQuery({
    queryKey: ["designations", "hierarchy"],
    queryFn: () => workforceApi.listDesignations(),
  });
  const territories = useQuery({
    queryKey: ["territories", "hierarchy"],
    queryFn: () => api<Page<MasterRecord>>(pageUrl("/territories", { size: 400 })),
  });
  const zones = useQuery({
    queryKey: ["zones", "hierarchy"],
    queryFn: () => workforceApi.listZones(),
  });
  const regions = useQuery({
    queryKey: ["regions", "hierarchy"],
    queryFn: () => workforceApi.listRegions(),
  });
  const roles = useQuery({
    queryKey: ["roles", "hierarchy"],
    queryFn: () => api<Page<MasterRecord>>(pageUrl("/roles", { size: 200 })),
  });

  useEffect(() => {
    if (!initialUserId) return;
    setSelectedUserId(initialUserId);
  }, [initialUserId]);

  useEffect(() => {
    const roots = hierarchy.data?.items ?? [];
    if (!roots.length) return;
    setExpanded((current) => (current.size === 0 ? new Set(flattenIds(roots)) : current));
    if (!selectedUserId || !hasNode(roots, selectedUserId)) {
      setSelectedUserId(roots[0].user_id);
    }
    setExpanded((current) => {
      if (current.size) return current;
      return new Set(roots.map((node) => node.user_id));
    });
  }, [hierarchy.data, selectedUserId]);

  const detail = useQuery({
    queryKey: ["workforce-hierarchy-detail", selectedUserId],
    queryFn: () => workforceApi.getHierarchyDetail(selectedUserId!),
    enabled: !!selectedUserId,
  });

  // Attendance/visit/order counts for the selected employee -- reuses the same list
  // endpoints the dedicated Attendance/Retailer Visits/Orders pages already call, each
  // with size=1 purely to read `.total` cheaply (same convention as useSystemReadiness).
  const activitySummary = useQuery({
    queryKey: ["workforce-hierarchy-activity", selectedUserId],
    queryFn: async () => {
      const [attendance, visits, orders] = await Promise.allSettled([
        api<Page<MasterRecord>>(pageUrl("/attendance", { user_id: selectedUserId, size: 1 })),
        api<Page<MasterRecord>>(pageUrl("/retailer-visits", { mr_user_id: selectedUserId, size: 1 })),
        api<Page<MasterRecord>>(pageUrl("/orders", { mr_user_id: selectedUserId, size: 1 })),
      ]);
      return {
        attendanceDays: attendance.status === "fulfilled" ? attendance.value.total : null,
        visits: visits.status === "fulfilled" ? visits.value.total : null,
        orders: orders.status === "fulfilled" ? orders.value.total : null,
      };
    },
    enabled: !!selectedUserId,
  });

  const filterSelect = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    options: WorkforceMasterRecord[] | MasterRecord[],
  ) => (
    <label className="normal-case tracking-normal">
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">All {label.toLowerCase()}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h2 className="section-title">Workforce Hierarchy</h2>
              <p className="muted-copy mt-1">
                View reporting relationships, employee assignments, and organizational coverage.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setViewMode("flowchart")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 transition ${viewMode === "flowchart" ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-100 dark:text-indigo-300" : "text-slate-600"}`}
                >
                  <GitFork size={13} /> Flow Chart
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 transition ${viewMode === "list" ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-100 dark:text-indigo-300" : "text-slate-600"}`}
                >
                  <ListTree size={13} /> List
                </button>
              </div>
              <Button variant="secondary" onClick={() => setExpanded(new Set(flattenIds(hierarchy.data?.items ?? [])))}>
                Expand All
              </Button>
              <Button variant="secondary" onClick={() => setExpanded(new Set())}>
                Collapse All
              </Button>
              <Button variant="secondary" onClick={() => hierarchy.refetch()}>
                <RefreshCw size={15} /> Refresh
              </Button>
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="normal-case tracking-normal xl:col-span-2">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">Search</span>
              <input
                value={String(filters.search ?? "")}
                onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value || undefined }))}
                placeholder="Employee, code, email, territory"
              />
            </label>
            {filterSelect("Division", String(filters.division_id ?? ""), (value) => setFilters((current) => ({ ...current, division_id: value || undefined })), divisions.data?.items ?? [])}
            {filterSelect("Designation", String(filters.designation_id ?? ""), (value) => setFilters((current) => ({ ...current, designation_id: value || undefined })), designations.data?.items ?? [])}
            {filterSelect("Territory", String(filters.territory_id ?? ""), (value) => setFilters((current) => ({ ...current, territory_id: value || undefined })), territories.data?.items ?? [])}
            {filterSelect("Zone", String(filters.zone_id ?? ""), (value) => setFilters((current) => ({ ...current, zone_id: value || undefined })), zones.data?.items ?? [])}
            {filterSelect("Region", String(filters.region_id ?? ""), (value) => setFilters((current) => ({ ...current, region_id: value || undefined })), regions.data?.items ?? [])}
            {filterSelect("Role", String(filters.role_id ?? ""), (value) => setFilters((current) => ({ ...current, role_id: value || undefined })), roles.data?.items ?? [])}
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">Employment Status</span>
              <select value={String(filters.employment_status ?? "")} onChange={(event) => setFilters((current) => ({ ...current, employment_status: event.target.value || undefined }))}>
                <option value="">All employment statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="on_hold">On Hold</option>
                <option value="resigned">Resigned</option>
              </select>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">Account Status</span>
              <select
                value={filters.is_active === undefined ? "" : filters.is_active ? "true" : "false"}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    is_active: event.target.value === "" ? undefined : event.target.value === "true",
                  }))
                }
              >
                <option value="">All account statuses</option>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </label>
          </div>
        </div>

        <div className="space-y-4 p-4">
          {hierarchy.data?.warnings?.length ? (
            <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {hierarchy.data.warnings.join(" • ")}
            </div>
          ) : null}
          {hierarchy.isLoading ? <div className="text-sm text-slate-500">Loading hierarchy...</div> : null}
          {hierarchy.isError ? <div className="text-sm text-rose-600">Unable to load the hierarchy right now.</div> : null}
          {!hierarchy.isLoading && !hierarchy.isError && !hierarchy.data?.items.length ? (
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-6 text-sm text-slate-500">No hierarchy nodes matched these filters.</div>
          ) : null}
          {viewMode === "flowchart" ? (
            <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-slate-50/70 p-5">
              <div className="inline-flex min-w-full flex-wrap items-start justify-center gap-8">
                {(hierarchy.data?.items ?? []).map((node) => (
                  <HierarchyFlowNode
                    key={node.user_id}
                    node={node}
                    expanded={expanded}
                    selectedId={selectedUserId}
                    onToggle={(userId) =>
                      setExpanded((current) => {
                        const next = new Set(current);
                        if (next.has(userId)) next.delete(userId);
                        else next.add(userId);
                        return next;
                      })
                    }
                    onSelect={setSelectedUserId}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {(hierarchy.data?.items ?? []).map((node) => (
                <HierarchyTreeNode
                  key={node.user_id}
                  node={node}
                  expanded={expanded}
                  selectedId={selectedUserId}
                  onToggle={(userId) =>
                    setExpanded((current) => {
                      const next = new Set(current);
                      if (next.has(userId)) next.delete(userId);
                      else next.add(userId);
                      return next;
                    })
                  }
                  onSelect={setSelectedUserId}
                />
              ))}
            </div>
          )}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 p-4">
          <h2 className="section-title">Employee Detail</h2>
          <p className="muted-copy mt-1">Select a hierarchy node to review employee profile, chain, and assignments.</p>
        </div>

        {!selectedUserId ? <div className="p-6 text-sm text-slate-500">Select an employee from the hierarchy tree.</div> : null}
        {detail.isLoading ? <div className="p-6 text-sm text-slate-500">Loading employee detail...</div> : null}
        {detail.isError ? <div className="p-6 text-sm text-rose-600">Unable to load employee detail right now.</div> : null}
        {detail.data ? (
          <div className="space-y-5 p-4">
            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xl font-semibold text-brand-900">{detail.data.employee.name}</p>
                    <Badge tone={detail.data.employee.is_active ? "green" : "slate"}>
                      {detail.data.employee.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    {[detail.data.employee.employee_code, detail.data.employee.role_name, detail.data.employee.designation_name]
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                </div>
                <PhoneActions phone={detail.data.employee.phone} entityType="User" entityName={detail.data.employee.name} />
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Email</p><p className="mt-1 text-sm text-slate-700">{detail.data.employee.email}</p></div>
                <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Phone</p><p className="mt-1 text-sm text-slate-700">{detail.data.employee.phone || "-"}</p></div>
                <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Division</p><p className="mt-1 text-sm text-slate-700">{detail.data.employee.division_name || "-"}</p></div>
                <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Manager</p><p className="mt-1 text-sm text-slate-700">{detail.data.employee.manager_name || "Unassigned"}</p></div>
                <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Territory</p><p className="mt-1 text-sm text-slate-700">{employeeTerritory(detail.data.employee)}</p></div>
                <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Work Type</p><p className="mt-1 text-sm text-slate-700">{titleCase(detail.data.employee.work_type)}</p></div>
                <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Employment Status</p><p className="mt-1 text-sm text-slate-700">{titleCase(detail.data.employee.employment_status)}</p></div>
                <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Joining Date</p><p className="mt-1 text-sm text-slate-700">{formatDateTime(detail.data.employee.joining_date)}</p></div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <Card className="p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Reporting Chain</p>
                <div className="mt-3 space-y-2">
                  {detail.data.manager_chain.length ? (
                    detail.data.manager_chain.map((manager) => (
                      <div key={manager.user_id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                        <p className="font-bold text-slate-900">{manager.full_name}</p>
                        <p className="text-xs text-slate-500">
                          {[manager.employee_code, manager.role_name, manager.territory_name].filter(Boolean).join(" • ")}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-slate-500">No manager chain available.</p>
                  )}
                </div>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Coverage</p>
                <div className="mt-3 space-y-2 text-sm text-slate-600">
                  <p>Direct reports: <span className="font-bold text-slate-900">{detail.data.direct_reports.length}</span></p>
                  <p>Total descendants: <span className="font-bold text-slate-900">{detail.data.descendants.length}</span></p>
                  <p>Manager assignment history: <span className="font-bold text-slate-900">{detail.data.manager_assignment_history.length}</span></p>
                  <p>Territory assignment history: <span className="font-bold text-slate-900">{detail.data.territory_assignment_history.length}</span></p>
                </div>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Activity Summary</p>
                <div className="mt-3 space-y-2 text-sm text-slate-600">
                  <p>Attendance records: <span className="font-bold text-slate-900">{activitySummary.data?.attendanceDays ?? "-"}</span></p>
                  <p>Retailer visits: <span className="font-bold text-slate-900">{activitySummary.data?.visits ?? "-"}</span></p>
                  <p>Orders generated: <span className="font-bold text-slate-900">{activitySummary.data?.orders ?? "-"}</span></p>
                </div>
              </Card>
            </div>

            {detail.data.warnings.length ? (
              <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {detail.data.warnings.join(" • ")}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {canEdit ? (
                <Button variant="secondary" onClick={() => onEditEmployee(detail.data.employee)}>
                  Edit Employee
                </Button>
              ) : null}
              {canAssignManager ? (
                <Button variant="secondary" onClick={() => onAssignManager(detail.data.employee)}>
                  Assign Manager
                </Button>
              ) : null}
              {canAssignTerritory ? (
                <Button variant="secondary" onClick={() => onAssignTerritory(detail.data.employee)}>
                  Assign Territory
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => onViewAssignments(detail.data.employee)}>
                View Assignment History
              </Button>
              <Button variant="secondary" onClick={() => onUserActivity(detail.data.employee.id)}>
                <Activity size={15} /> View Audit Activity
              </Button>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

