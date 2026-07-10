"use client";

import { Upload } from "lucide-react";

export function BulkImportDialog({ onImport, label = "Import CSV" }: { onImport: (file: File) => void; label?: string }) {
  return (
    <label className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-800 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-200 hover:bg-brand-50">
      <Upload size={16} /> {label}
      <input type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) onImport(file); event.target.value = ""; }} />
    </label>
  );
}
