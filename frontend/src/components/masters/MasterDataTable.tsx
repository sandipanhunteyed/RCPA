"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Copy, Edit2, Eye, Filter, MoreHorizontal, RotateCcw, Search, SlidersHorizontal, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhoneActions } from "@/components/ui/PhoneActions";
import { Badge } from "@/components/ui/badge";
import { MASTER_COLUMN_STORAGE_KEYS, MASTER_TABLE_REGISTRY, type LookupMaps, type MasterKey } from "@/lib/masterTableRegistry";
import type { MasterRecord } from "@/types/master";

function formatDate(value?: string) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value));
}

export type StatusFilter = "active" | "inactive" | "all";

export function MasterDataTable({
  masterKey,
  title,
  rows,
  search,
  selectedIds,
  lookups,
  statusFilter,
  includeDeleted,
  page,
  size,
  total,
  onSearch,
  onStatusFilterChange,
  onIncludeDeletedChange,
  onPageChange,
  onEdit,
  onDelete,
  onToggleStatus,
  onAudit,
  onRestore,
  onMerge,
  onToggleRow,
  onToggleAll,
  onBulkAction,
}: {
  masterKey: MasterKey;
  title: string;
  rows: MasterRecord[];
  search: string;
  selectedIds: string[];
  lookups?: LookupMaps;
  statusFilter: StatusFilter;
  includeDeleted: boolean;
  page: number;
  size: number;
  total: number;
  onSearch: (value: string) => void;
  onStatusFilterChange: (value: StatusFilter) => void;
  onIncludeDeletedChange: (value: boolean) => void;
  onPageChange: (page: number) => void;
  onEdit: (row: MasterRecord) => void;
  onDelete: (row: MasterRecord) => void;
  onToggleStatus: (row: MasterRecord) => void;
  onAudit: (row: MasterRecord) => void;
  onRestore: (row: MasterRecord) => void;
  onMerge: (row: MasterRecord) => void;
  onToggleRow: (rowId: string) => void;
  onToggleAll: () => void;
  onBulkAction: (action: "activate" | "deactivate" | "delete") => void;
}) {
  const headerRef = useRef<HTMLInputElement>(null);
  const [showColumns, setShowColumns] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const registry = MASTER_TABLE_REGISTRY[masterKey];
  const storageKey = MASTER_COLUMN_STORAGE_KEYS[masterKey];
  const defaultColumns = useMemo(() => registry.filter((column) => column.defaultVisible !== false).map((column) => column.key), [registry]);
  const requiredColumns = useMemo(() => registry.filter((column) => column.required).map((column) => column.key), [registry]);
  const [visibleColumns, setVisibleColumns] = useState<string[]>(() => registry.filter((column) => column.defaultVisible !== false).map((column) => column.key));

  const visibleIds = useMemo(() => rows.map((row) => row.id), [rows]);
  const selectedVisible = useMemo(() => visibleIds.filter((id) => selectedIds.includes(id)), [visibleIds, selectedIds]);
  const allVisibleSelected = visibleIds.length > 0 && selectedVisible.length === visibleIds.length;
  const someVisibleSelected = selectedVisible.length > 0 && !allVisibleSelected;

  useEffect(() => {
    if (headerRef.current) {
      headerRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(storageKey);
    if (!saved) {
      setVisibleColumns(defaultColumns);
      return;
    }
    try {
      const parsed = JSON.parse(saved) as string[];
      const allowed = registry.map((column) => column.key);
      const next = Array.from(new Set([...requiredColumns, ...parsed.filter((key) => allowed.includes(key))]));
      setVisibleColumns(next.length ? next : defaultColumns);
    } catch {
      setVisibleColumns(defaultColumns);
    }
  }, [defaultColumns, registry, requiredColumns, storageKey]);

  useEffect(() => {
    setOpenMenuId(null);
  }, [masterKey, rows.length]);

  const activeColumns = useMemo(() => registry.filter((column) => visibleColumns.includes(column.key)), [registry, visibleColumns]);

  function persistColumns(next: string[]) {
    const allowed = registry.map((column) => column.key);
    const merged = Array.from(new Set([...requiredColumns, ...next.filter((key) => allowed.includes(key))]));
    setVisibleColumns(merged);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(storageKey, JSON.stringify(merged));
    }
  }

  function toggleColumn(key: string) {
    if (requiredColumns.includes(key)) return;
    persistColumns(visibleColumns.includes(key) ? visibleColumns.filter((item) => item !== key) : [...visibleColumns, key]);
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-white/70 bg-white/90 shadow-soft backdrop-blur">
      <div className="flex flex-col gap-4 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="section-title capitalize">{title}</h2>
          <p className="muted-copy">Search, filter, maintain status, import/export and manage audit-ready master records.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative min-w-[260px] normal-case tracking-normal">
            <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
            <input className="pl-9" placeholder="Search records" value={search} onChange={(event) => onSearch(event.target.value)} />
          </label>
          <div className="relative">
            <Button variant="secondary" onClick={() => setShowFilters((current) => !current)}><Filter size={16} /> Filters</Button>
            {showFilters && (
              <div className="absolute right-0 z-20 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-soft">
                <p className="mb-2 text-sm font-black text-brand-900">Status</p>
                <div className="space-y-1">
                  {(["active", "inactive", "all"] as StatusFilter[]).map((option) => (
                    <label key={option} className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-semibold normal-case tracking-normal text-slate-700 hover:bg-slate-50">
                      <input type="radio" name="status-filter" checked={statusFilter === option} onChange={() => onStatusFilterChange(option)} />
                      {option === "active" ? "Active only" : option === "inactive" ? "Inactive only" : "All statuses"}
                    </label>
                  ))}
                </div>
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <label className="flex items-center gap-2 text-sm font-semibold normal-case tracking-normal text-slate-700">
                    <input type="checkbox" checked={includeDeleted} onChange={(event) => onIncludeDeletedChange(event.target.checked)} />
                    Include deleted records
                  </label>
                  <p className="mt-1 text-xs text-slate-400">Deleted records can be restored from the row actions menu.</p>
                </div>
              </div>
            )}
          </div>
          <div className="relative">
            <Button variant="secondary" onClick={() => setShowColumns((current) => !current)}><SlidersHorizontal size={16} /> Columns</Button>
            {showColumns && (
              <div className="absolute right-0 z-20 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-soft">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-black text-brand-900">Visible columns</p>
                  <button type="button" className="inline-flex items-center gap-1 text-xs font-bold text-slate-500" onClick={() => persistColumns(defaultColumns)}><RotateCcw size={12} /> Reset</button>
                </div>
                <div className="space-y-2">
                  {registry.map((column) => (
                    <label key={column.key} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">
                      <span>{column.heading}</span>
                      <input type="checkbox" checked={visibleColumns.includes(column.key)} disabled={requiredColumns.includes(column.key)} onChange={() => toggleColumn(column.key)} />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 text-xs font-bold text-slate-500">
        <span className="rounded-full bg-white px-3 py-1 shadow-sm">{rows.length} records</span>
        <span className="rounded-full bg-white px-3 py-1 shadow-sm">{selectedVisible.length} selected</span>
        <button type="button" disabled={!selectedVisible.length} onClick={() => onBulkAction("activate")} className="rounded-full bg-white px-3 py-1 shadow-sm disabled:opacity-50">Bulk activate</button>
        <button type="button" disabled={!selectedVisible.length} onClick={() => onBulkAction("deactivate")} className="rounded-full bg-white px-3 py-1 shadow-sm disabled:opacity-50">Bulk deactivate</button>
        <button type="button" disabled={!selectedVisible.length} onClick={() => onBulkAction("delete")} className="rounded-full bg-white px-3 py-1 shadow-sm disabled:opacity-50">Bulk delete</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
            <tr>
              <th className="px-5 py-4"><input ref={headerRef} type="checkbox" className="size-4" checked={allVisibleSelected} onChange={onToggleAll} /></th>
              {activeColumns.map((column) => <th key={column.key} className="whitespace-nowrap px-5 py-4">{column.heading}</th>)}
              <th className="px-5 py-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 transition hover:bg-brand-50/40">
                <td className="px-5 py-4"><input type="checkbox" className="size-4" checked={selectedIds.includes(row.id)} onChange={() => onToggleRow(row.id)} /></td>
                {activeColumns.map((column) => {
                  const value = column.getValue(row, lookups);
                  const secondary = column.getSecondary?.(row, lookups);
                  if (column.type === "identity") {
                    return <td key={column.key} className="whitespace-nowrap px-5 py-4"><p className="font-black text-slate-900">{value}</p><p className="text-xs font-semibold text-slate-400">{secondary || `ID ${row.id.slice(0, 8)}`}</p></td>;
                  }
                  if (column.type === "phone") {
                    return <td key={column.key} className="px-5 py-4 text-slate-600"><div className="whitespace-nowrap">{value}</div>{secondary ? <div className="mt-1 text-xs text-slate-400">{secondary}</div> : null}<div className="mt-2"><PhoneActions phone={String(row.phone ?? "")} alternatePhone={String(row.alternate_phone ?? "")} entityType={title.replace(" Master", "")} entityName={row.name} compact /></div></td>;
                  }
                  if (column.type === "status") {
                    return (
                      <td key={column.key} className="whitespace-nowrap px-5 py-4">
                        <div className="flex flex-wrap gap-1.5">
                          <Badge tone={row.is_active ? "green" : "slate"}>{row.is_active ? "Active" : "Inactive"}</Badge>
                          {row.is_deleted ? <Badge tone="red">Deleted</Badge> : null}
                        </div>
                      </td>
                    );
                  }
                  if (column.type === "updated") {
                    return <td key={column.key} className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDate(String(row.updated_at ?? ""))}</td>;
                  }
                  return <td key={column.key} className="px-5 py-4 text-slate-600"><div>{value}</div>{secondary ? <div className="mt-1 text-xs text-slate-400">{secondary}</div> : null}</td>;
                })}
                <td className="px-5 py-4">
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" title="Edit" onClick={() => onEdit(row)}><Edit2 size={15} /></Button>
                    <div className="relative">
                      <Button variant="ghost" title="More actions" onClick={() => setOpenMenuId((current) => current === row.id ? null : row.id)}><MoreHorizontal size={15} /></Button>
                      {openMenuId === row.id ? (
                        <div className="absolute right-0 z-20 mt-2 w-52 rounded-2xl border border-slate-200 bg-white p-2 shadow-soft">
                          {row.is_deleted ? (
                            <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-emerald-700 hover:bg-emerald-50" onClick={() => { setOpenMenuId(null); onRestore(row); }}><RotateCcw size={14} /> Restore</button>
                          ) : (
                            <>
                              <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => { setOpenMenuId(null); onEdit(row); }}><Edit2 size={14} /> Edit</button>
                              <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => { setOpenMenuId(null); onToggleStatus(row); }}>{row.is_active ? <XCircle size={14} /> : <CheckCircle2 size={14} />}{row.is_active ? "Deactivate" : "Activate"}</button>
                              <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => { setOpenMenuId(null); onAudit(row); }}><Eye size={14} /> Audit History</button>
                              <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={() => { setOpenMenuId(null); onMerge(row); }}><Copy size={14} /> Mark as Duplicate...</button>
                              <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-rose-700 hover:bg-rose-50" onClick={() => { setOpenMenuId(null); onDelete(row); }}><Trash2 size={14} /> Delete</button>
                            </>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td className="p-12 text-center" colSpan={activeColumns.length + 2}><div className="mx-auto max-w-sm"><div className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Search size={22} /></div><h3 className="mt-4 font-black text-brand-900">No records found</h3><p className="muted-copy mt-1">Try another search or import records from CSV.</p></div></td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
        <span>
          {total > 0 ? `Showing ${(page - 1) * size + 1}-${Math.min(page * size, total)} of ${total} records` : "No records"}
        </span>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Previous</Button>
          <Button variant="secondary" disabled={page * size >= total} onClick={() => onPageChange(page + 1)}>Next</Button>
        </div>
      </div>
    </section>
  );
}
