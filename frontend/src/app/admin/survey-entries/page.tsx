"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Search, SlidersHorizontal, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, downloadExport } from "@/lib/api";
import type { Page } from "@/types/master";
import type { EntryStatus, SurveyEntry } from "@/types/survey";

const statuses: EntryStatus[] = ["draft", "submitted", "approved", "rejected"];

export default function SurveyReviewPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<EntryStatus | "all">("all");
  const [search, setSearch] = useState("");
  const entries = useQuery({ queryKey: ["all-entries"], queryFn: () => api<Page<SurveyEntry>>("/survey-entries?size=100") });
  const action = useMutation({ mutationFn: ({ id, act }: { id: string; act: "approve" | "reject" }) => api(`/survey-entries/${id}/${act}`, { method: "POST", body: act === "reject" ? JSON.stringify({ reason: "Needs correction" }) : undefined }), onSuccess: () => qc.invalidateQueries({ queryKey: ["all-entries"] }) });
  const rows = useMemo(() => (entries.data?.items ?? []).filter((entry) => (statusFilter === "all" || entry.status === statusFilter) && entry.id.toLowerCase().includes(search.toLowerCase())), [entries.data, statusFilter, search]);
  const counts = Object.fromEntries(statuses.map((status) => [status, (entries.data?.items ?? []).filter((entry) => entry.status === status).length]));
  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"><div><h2 className="text-2xl font-black tracking-tight text-brand-900">Survey Review & Approvals</h2><p className="muted-copy">Review submitted RCPA entries, approve clean records, reject corrections and export filtered data.</p></div><div className="flex gap-2"><Button variant="secondary" onClick={() => downloadExport("csv")}><Download size={16} /> CSV</Button><Button variant="secondary" onClick={() => downloadExport("xlsx")}><Download size={16} /> XLSX</Button></div></div>
      <div className="mb-4 grid gap-3 md:grid-cols-4">{statuses.map((status) => <Card key={status} className="p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-400">{status}</p><p className="mt-1 text-2xl font-black text-brand-900">{counts[status] ?? 0}</p></Card>)}</div>
      <Card className="overflow-hidden"><div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between"><div className="flex flex-wrap gap-2"><button onClick={() => setStatusFilter("all")} className={`rounded-xl px-3 py-2 text-sm font-bold ${statusFilter === "all" ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}>All</button>{statuses.map((status) => <button key={status} onClick={() => setStatusFilter(status)} className={`rounded-xl px-3 py-2 text-sm font-bold capitalize ${statusFilter === status ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}>{status}</button>)}</div><div className="flex gap-2"><label className="relative max-w-sm normal-case tracking-normal"><Search className="absolute left-3 top-2.5 text-slate-400" size={16} /><input className="pl-9" placeholder="Search entry id" value={search} onChange={(event) => setSearch(event.target.value)} /></label><Button variant="secondary"><SlidersHorizontal size={16} /> Filters</Button></div></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm"><tr><th className="p-4">Entry</th><th className="p-4">Status</th><th className="p-4">Captured Fields</th><th className="p-4">Workflow</th><th className="p-4 text-right">Actions</th></tr></thead><tbody>{rows.map((entry) => <tr key={entry.id} className="border-t border-slate-100 hover:bg-brand-50/40"><td className="p-4"><p className="font-black text-slate-900">#{entry.id.slice(0, 8)}</p><p className="text-xs text-slate-500">Product {entry.product_id.slice(0, 8)}</p></td><td className="p-4"><Badge tone={entry.status === "approved" ? "green" : entry.status === "rejected" ? "red" : entry.status === "submitted" ? "blue" : "amber"}>{entry.status}</Badge></td><td className="p-4 font-bold text-slate-700">{entry.values.length}</td><td className="p-4 text-slate-500">{entry.status === "submitted" ? "Manager review required" : entry.status === "approved" ? "Locked approved record" : "Editable workflow"}</td><td className="p-4"><div className="flex justify-end gap-2"><Button variant="secondary" disabled={entry.status === "approved"} onClick={() => action.mutate({ id: entry.id, act: "approve" })}><Check size={15} /> Approve</Button><Button variant="danger" disabled={entry.status === "approved"} onClick={() => action.mutate({ id: entry.id, act: "reject" })}><X size={15} /> Reject</Button></div></td></tr>)}{!rows.length && <tr><td colSpan={5} className="p-12 text-center text-slate-500">No entries match the selected filters.</td></tr>}</tbody></table></div></Card>
    </AppShell>
  );
}
