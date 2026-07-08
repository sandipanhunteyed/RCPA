"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { MasterDataTable } from "@/components/masters/MasterDataTable";
import { MasterEditDrawer } from "@/components/masters/MasterEditDrawer";
import { BulkImportDialog } from "@/components/masters/BulkImportDialog";
import { api, getToken, pageUrl } from "@/lib/api";
import type { MasterRecord, Page } from "@/types/master";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api";
const masters = ["products", "retailers", "competitors", "doctors", "hospitals", "territories", "specialities", "degrees", "companies", "roles"];

async function downloadMaster(master: string) {
  const token = getToken();
  const response = await fetch(`${API_URL}/${master}/export.csv`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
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
  const save = useMutation({ mutationFn: (values: Partial<MasterRecord>) => editing ? api(`/${master}/${editing.id}`, { method: "PATCH", body: JSON.stringify(values) }) : api(`/${master}`, { method: "POST", body: JSON.stringify(values) }), onSuccess: () => { setDrawer(false); setEditing(undefined); qc.invalidateQueries({ queryKey: ["master"] }); toast({ title: "Master saved", tone: "success" }); } });
  const remove = useMutation({ mutationFn: (row: MasterRecord) => api(`/${master}/${row.id}`, { method: "DELETE" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["master"] }); toast({ title: "Record deleted", tone: "success" }); } });
  const importCsv = useMutation({ mutationFn: async (file: File) => { const fd = new FormData(); fd.append("file", file); const token = getToken(); const response = await fetch(`${API_URL}/${master}/bulk-import`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd }); if (!response.ok) throw new Error("Import failed"); return response.json(); }, onSuccess: (result) => { qc.invalidateQueries({ queryKey: ["master"] }); toast({ title: "Import complete", description: `${result.created ?? 0} created, ${result.updated ?? 0} updated`, tone: "success" }); }, onError: () => toast({ title: "Import failed", tone: "error" }) });
  return (
    <AppShell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 overflow-x-auto">{masters.map((item) => <button key={item} onClick={() => setMaster(item)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${master === item ? "bg-brand-600 text-white" : "bg-white text-slate-600"}`}>{item}</button>)}</div>
        <div className="flex flex-wrap gap-2"><BulkImportDialog onImport={(file) => importCsv.mutate(file)} /><Button variant="secondary" onClick={() => downloadMaster(master).then(() => toast({ title: "Export started", tone: "success" }))}><Download size={16} /> Export CSV</Button><Button onClick={() => { setEditing(undefined); setDrawer(true); }}><Plus size={16} /> Add</Button></div>
      </div>
      <MasterDataTable title={`${master} master`} rows={data.data?.items ?? []} search={search} onSearch={setSearch} onEdit={(row) => { setEditing(row); setDrawer(true); }} onDelete={(row) => setDeleteRow(row)} />
      <MasterEditDrawer open={drawer} record={editing} onClose={() => setDrawer(false)} onSave={(values) => save.mutate(values)} />
      <ConfirmDialog open={Boolean(deleteRow)} title="Soft delete record?" description="The record can be restored from the API and historical survey data remains intact." confirmLabel="Delete" tone="danger" onCancel={() => setDeleteRow(undefined)} onConfirm={() => { if (deleteRow) remove.mutate(deleteRow); setDeleteRow(undefined); }} />
    </AppShell>
  );
}