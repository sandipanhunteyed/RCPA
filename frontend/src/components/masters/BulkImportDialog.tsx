"use client";

import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BulkImportDialog({ onImport }: { onImport: (file: File) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:border-brand-200">
      <Upload size={16} /> Bulk Import CSV
      <input type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) onImport(file); event.target.value = ""; }} />
    </label>
  );
}