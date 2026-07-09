"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { MasterDataTable } from "@/components/masters/MasterDataTable";
import { MasterEditDrawer } from "@/components/masters/MasterEditDrawer";
import { BulkImportDialog } from "@/components/masters/BulkImportDialog";
import { api, getToken, pageUrl } from "@/lib/api";
import type { MasterRecord, Page } from "@/types/master";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api";
const masters = ["products", "retailers", "competitors", "doctors", "hospitals", "territories", "specialities", "degrees", "companies", "roles"];
const labels: Record<string, string> = { products: "Product", retailers: "Retailer", competitors: "Competitor", doctors: "Doctor", hospitals: "Hospital / Clinic", territories: "Area / Territory", specialities: "Speciality", degrees: "Degree", companies: "Company", roles: "Role" };

async function downloadMaster(master: string) {
  const token = getToken();
  const response = await fetch(`${API_URL}/${master}/export.csv`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error("Export failed");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${master}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function MastersPage() {
  const qc = useQueryClient();
  const [master, setMaster] = useState("products");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<MasterRecord | undefined>();
  const [drawer, setDrawer] = useState(false);
  const [deleteRow, setDeleteRow] = useState<MasterRecord>();
  const data = useQuery({ queryKey: ["master", master, search], queryFn: () => api<Page<MasterRecord>>(pageUrl(`/${master}`, { search, size: 50 })) });
  const save = useMutation({ mutationFn: (values: Partial<MasterRecord>) => editing ? api(`/${master}/${editing.id}`, { method: "PATCH", body: JSON.stringify(values) }) : api(`/${master}`, { method: "POST", body: JSON.stringify(values) }), onSuccess: () => { setDrawer(false); setEditing(undefined); qc.invalidateQueries({ queryKey: ["master"] }); toast({ title: "Master saved", tone: "success" }); }, onError: (error) => toast({ title: "Could not save master", description: error instanceof Error ? error.message : "Please review the form.", tone: "error" }) });
  const remove = useMutation({ mutationFn: (row: MasterRecord) => api(`/${master}/${row.id}`, { method: "DELETE" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["master"] }); toast({ title: "Record deleted", tone: "success" }); } });
  const importCsv = useMutation({ mutationFn: async (file: File) => { const fd = new FormData(); fd.append("file", file); const token = getToken(); const response = await fetch(`${API_URL}/${master}/bulk-import`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd }); if (!response.ok) throw new Error("Import failed"); return response.json(); }, onSuccess: (result) => { qc.invalidateQueries({ queryKey: ["master"] }); toast({ title: "Import complete", description: `${result.created ?? 0} created, ${result.updated ?? 0} updated`, tone: "success" }); }, onError: () => toast({ title: "Import failed", tone: "error" }) });
  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div><h2 className="text-2xl font-black tracking-tight text-brand-900">Master Data Management</h2><p className="muted-copy">Maintain products, retailers, doctors, hospitals, competitors, territories and company controls from one workspace.</p></div>
        <div className="flex flex-wrap gap-2"><BulkImportDialog onImport={(file) => importCsv.mutate(file)} /><Button variant="secondary" onClick={() => downloadMaster(master).then(() => toast({ title: "Export started", tone: "success" })).catch(() => toast({ title: "Export failed", tone: "error" }))}><Download size={16} /> Export CSV</Button><Button onClick={() => { setEditing(undefined); setDrawer(true); }}><Plus size={16} /> Add {labels[master]}</Button></div>
      </div>
      <Card className="mb-5 p-3"><div className="flex gap-2 overflow-x-auto">{masters.map((item) => <button key={item} onClick={() => setMaster(item)} className={`min-w-max rounded-xl px-4 py-3 text-left text-sm font-black transition ${master === item ? "bg-brand-600 text-white shadow-soft" : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800"}`}><span>{labels[item]}</span><span className="ml-2 rounded-full bg-white/20 px-2 py-0.5 text-[11px]">Master</span></button>)}</div></Card>
      <div className="mb-4 grid gap-3 md:grid-cols-3"><Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Active master</p><p className="mt-1 text-xl font-black text-brand-900">{labels[master]}</p></Card><Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Records</p><p className="mt-1 text-xl font-black text-brand-900">{data.data?.total ?? 0}</p></Card><Card className="flex items-center justify-between p-4"><div><p className="text-xs font-black uppercase text-slate-400">Data hygiene</p><p className="mt-1 font-black text-emerald-700">Merge duplicate ready</p></div><Button variant="secondary" onClick={() => qc.invalidateQueries({ queryKey: ["master"] })}><RefreshCw size={16} /></Button></Card></div>
      <MasterDataTable title={`${labels[master]} Master`} rows={data.data?.items ?? []} search={search} onSearch={setSearch} onEdit={(row) => { setEditing(row); setDrawer(true); }} onDelete={(row) => setDeleteRow(row)} />
      <MasterEditDrawer master={master} open={drawer} record={editing} onClose={() => setDrawer(false)} onSave={(values) => save.mutate(values)} />
      <ConfirmDialog open={Boolean(deleteRow)} title="Soft delete record?" description="The record can be restored from the API and historical survey data remains intact." confirmLabel="Delete" tone="danger" onCancel={() => setDeleteRow(undefined)} onConfirm={() => { if (deleteRow) remove.mutate(deleteRow); setDeleteRow(undefined); }} />
    </AppShell>
  );
}
