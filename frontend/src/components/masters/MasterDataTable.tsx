"use client";

import { useEffect, useMemo, useRef } from "react";
import { Edit2, Filter, MoreHorizontal, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhoneActions } from "@/components/ui/PhoneActions";
import { Badge } from "@/components/ui/badge";
import type { MasterRecord } from "@/types/master";

function value(row: MasterRecord, keys: string[]) {
  const key = keys.find((item) => row[item]);
  return key ? String(row[key]) : "-";
}

function secondaryValue(row: MasterRecord) {
  const preferred = value(row, ["doctor_code", "code", "sku"]);
  return preferred !== "-" ? preferred : `ID ${row.id.slice(0, 8)}`;
}

export function MasterDataTable({
  title,
  rows,
  search,
  selectedIds,
  onSearch,
  onEdit,
  onDelete,
  onToggleRow,
  onToggleAll,
  onBulkAction,
}: {
  title: string;
  rows: MasterRecord[];
  search: string;
  selectedIds: string[];
  onSearch: (value: string) => void;
  onEdit: (row: MasterRecord) => void;
  onDelete: (row: MasterRecord) => void;
  onToggleRow: (rowId: string) => void;
  onToggleAll: () => void;
  onBulkAction: (action: "activate" | "deactivate" | "delete") => void;
}) {
  const headerRef = useRef<HTMLInputElement>(null);
  const visibleIds = useMemo(() => rows.map((row) => row.id), [rows]);
  const selectedVisible = useMemo(() => visibleIds.filter((id) => selectedIds.includes(id)), [visibleIds, selectedIds]);
  const allVisibleSelected = visibleIds.length > 0 && selectedVisible.length === visibleIds.length;
  const someVisibleSelected = selectedVisible.length > 0 && !allVisibleSelected;

  useEffect(() => {
    if (headerRef.current) {
      headerRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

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
          <Button variant="secondary"><Filter size={16} /> Filters</Button>
          <Button variant="secondary"><SlidersHorizontal size={16} /> Columns</Button>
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
            <tr><th className="p-4"><input ref={headerRef} type="checkbox" className="size-4" checked={allVisibleSelected} onChange={onToggleAll} /></th><th className="p-4">Record</th><th className="p-4">Business Detail</th><th className="p-4">Status</th><th className="p-4">Updated</th><th className="p-4 text-right">Actions</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 transition hover:bg-brand-50/40">
                <td className="p-4"><input type="checkbox" className="size-4" checked={selectedIds.includes(row.id)} onChange={() => onToggleRow(row.id)} /></td>
                <td className="p-4"><p className="font-black text-slate-900">{row.name}</p><p className="text-xs font-semibold text-slate-400">{secondaryValue(row)}</p></td>
                <td className="p-4 text-slate-600"><div className="max-w-sm truncate">{value(row, ["doctor_code", "phone", "alternate_phone", "email", "code", "sku", "description", "category", "area", "city"])}</div><PhoneActions phone={String(row.phone ?? "")} alternatePhone={String(row.alternate_phone ?? "")} entityType={title.replace(" Master", "")} entityName={row.name} compact /></td>
                <td className="p-4"><Badge tone={row.is_active ? "green" : "slate"}>{row.is_active ? "Active" : "Inactive"}</Badge></td>
                <td className="p-4 text-slate-500">{row.updated_at ? new Date(row.updated_at).toLocaleDateString() : "-"}</td>
                <td className="p-4"><div className="flex justify-end gap-1"><Button variant="ghost" onClick={() => onEdit(row)}><Edit2 size={15} /></Button><Button variant="ghost" onClick={() => onDelete(row)}><Trash2 size={15} /></Button><Button variant="ghost"><MoreHorizontal size={15} /></Button></div></td>
              </tr>
            ))}
            {!rows.length && <tr><td className="p-12 text-center" colSpan={6}><div className="mx-auto max-w-sm"><div className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Search size={22} /></div><h3 className="mt-4 font-black text-brand-900">No records found</h3><p className="muted-copy mt-1">Try another search or import records from CSV.</p></div></td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between"><span>Showing first {rows.length} records</span><div className="flex gap-2"><Button variant="secondary">Previous</Button><Button variant="secondary">Next</Button></div></div>
    </section>
  );
}

