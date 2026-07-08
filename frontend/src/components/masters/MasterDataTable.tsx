"use client";

import { Edit2, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { MasterRecord } from "@/types/master";

export function MasterDataTable({ title, rows, search, onSearch, onEdit, onDelete }: { title: string; rows: MasterRecord[]; search: string; onSearch: (value: string) => void; onEdit: (row: MasterRecord) => void; onDelete: (row: MasterRecord) => void }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 md:flex-row md:items-center md:justify-between">
        <h2 className="font-bold text-brand-900">{title}</h2>
        <label className="relative max-w-sm">
          <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
          <input className="pl-9" placeholder="Search records" value={search} onChange={(event) => onSearch(event.target.value)} />
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="p-3">Name</th><th className="p-3">Status</th><th className="p-3">Updated</th><th className="p-3 text-right">Actions</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100">
                <td className="p-3 font-semibold">{row.name}</td>
                <td className="p-3"><Badge tone={row.is_active ? "green" : "slate"}>{row.is_active ? "Active" : "Inactive"}</Badge></td>
                <td className="p-3 text-slate-500">{row.updated_at ? new Date(row.updated_at).toLocaleDateString() : "-"}</td>
                <td className="p-3">
                  <div className="flex justify-end gap-1"><Button variant="ghost" onClick={() => onEdit(row)}><Edit2 size={15} /></Button><Button variant="ghost" onClick={() => onDelete(row)}><Trash2 size={15} /></Button></div>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td className="p-8 text-center text-slate-500" colSpan={4}>No records yet. Add a new item or import CSV.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
