"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, downloadExport } from "@/lib/api";
import type { Page } from "@/types/master";
import type { SurveyEntry } from "@/types/survey";

export default function SurveyReviewPage() {
  const qc = useQueryClient();
  const entries = useQuery({ queryKey: ["all-entries"], queryFn: () => api<Page<SurveyEntry>>("/survey-entries?size=100") });
  const action = useMutation({ mutationFn: ({ id, act }: { id: string; act: "approve" | "reject" }) => api(`/survey-entries/${id}/${act}`, { method: "POST", body: act === "reject" ? JSON.stringify({ reason: "Needs correction" }) : undefined }), onSuccess: () => qc.invalidateQueries({ queryKey: ["all-entries"] }) });
  return (
    <AppShell>
      <div className="mb-4 flex items-center justify-between"><h1 className="text-xl font-bold text-brand-900">Survey Review</h1><div className="flex gap-2"><Button variant="secondary" onClick={() => downloadExport("csv")}><Download size={16} /> CSV</Button><Button variant="secondary" onClick={() => downloadExport("xlsx")}><Download size={16} /> XLSX</Button></div></div>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Entry</th><th className="p-3">Status</th><th className="p-3">Fields</th><th className="p-3 text-right">Actions</th></tr></thead>
          <tbody>{entries.data?.items.map((entry) => <tr key={entry.id} className="border-t border-slate-100"><td className="p-3 font-semibold">{entry.id.slice(0, 8)}</td><td className="p-3"><Badge>{entry.status}</Badge></td><td className="p-3">{entry.values.length}</td><td className="p-3"><div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => action.mutate({ id: entry.id, act: "approve" })}><Check size={15} /> Approve</Button><Button variant="danger" onClick={() => action.mutate({ id: entry.id, act: "reject" })}><X size={15} /> Reject</Button></div></td></tr>)}</tbody>
        </table>
      </Card>
    </AppShell>
  );
}
