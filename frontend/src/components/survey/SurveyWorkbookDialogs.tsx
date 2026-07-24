"use client";

import { useEffect, useState } from "react";
import { Download, FileSpreadsheet, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export type SurveyWorkbookImportError = {
  sheet?: string | null;
  row?: number | null;
  field?: string | null;
  error: string;
};

export type SurveyWorkbookImportSummary = {
  products_processed?: number;
  total_rows_processed?: number;
  rows_imported?: number;
  rows_skipped?: number;
  created?: number;
  updated?: number;
  skipped?: number;
  failed?: number;
  errors: SurveyWorkbookImportError[];
};

export function SurveyWorkbookImportDialog({
  open,
  importing,
  title,
  subtitle,
  onClose,
  onDownloadTemplate,
  onImport,
}: {
  open: boolean;
  importing: boolean;
  title: string;
  subtitle: string;
  onClose: () => void;
  onDownloadTemplate: () => void;
  onImport: (file: File) => void;
}) {
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    if (!open) setFile(null);
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 py-8">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <h2 className="text-xl font-black text-brand-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
            aria-label="Close survey import dialog"
          >
            <X size={16} />
          </button>
        </div>
        <div className="grid gap-5 overflow-y-auto p-6 lg:grid-cols-[1.1fr_0.9fr]">
          <Card className="rounded-2xl border-brand-100 bg-brand-50/60 p-5 shadow-sm">
            <div className="flex items-center gap-2 text-brand-900">
              <FileSpreadsheet size={18} />
              <h3 className="text-base font-black">Instructions</h3>
            </div>
            <ul className="mt-4 space-y-2 text-sm text-slate-600">
              <li className="flex gap-2"><span className="mt-1 text-brand-600">?</span><span>The workbook must contain the expected product sheet names: ABSOVIT LC, ABSOLIV, DOREMAX, and QUORAHEAL.</span></li>
              <li className="flex gap-2"><span className="mt-1 text-brand-600">?</span><span>Column positions matter, especially the repeated MRP columns. Do not rearrange headers.</span></li>
              <li className="flex gap-2"><span className="mt-1 text-brand-600">?</span><span>Blank rows are ignored. Active masters are resolved using the current RCPA workbook rules during import.</span></li>
              <li className="flex gap-2"><span className="mt-1 text-brand-600">?</span><span>Use the sample workbook below if you want the exact sheet format before importing your file.</span></li>
            </ul>
            <div className="mt-5 rounded-xl border border-white/70 bg-white/80 p-4">
              <h4 className="text-sm font-black text-brand-900">Download template</h4>
              <p className="mt-1 text-sm text-slate-500">Filename: rcpa-import-sample.xlsx</p>
              <Button className="mt-3" variant="secondary" onClick={onDownloadTemplate}>
                <Download size={16} /> Download Sample Workbook
              </Button>
            </div>
          </Card>
          <Card className="rounded-2xl p-5 shadow-sm ring-2 ring-brand-200">
            <h3 className="text-base font-black text-brand-900">Choose File</h3>
            <p className="mt-1 text-sm text-slate-500">Select an `.xlsx` or `.xlsm` workbook that follows the official RCPA product-sheet format.</p>
            <label className="mt-4 flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center transition hover:border-brand-200 hover:bg-brand-50/40">
              <Upload size={20} className="text-brand-700" />
              <span className="mt-3 text-sm font-bold text-slate-800">Drag and drop workbook here or choose a file</span>
              <span className="mt-1 text-xs text-slate-500">Accepted formats: `.xlsx`, `.xlsm`</span>
              <input
                type="file"
                accept=".xlsx,.xlsm"
                className="hidden"
                onChange={(event) => {
                  const nextFile = event.target.files?.[0] ?? null;
                  setFile(nextFile);
                  event.target.value = "";
                }}
              />
            </label>
            <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-600">
              {file ? (
                <div className="space-y-1">
                  <p className="font-bold text-slate-800">{file.name}</p>
                  <p>{(file.size / 1024).toFixed(1)} KB</p>
                  <button type="button" onClick={() => setFile(null)} className="text-sm font-bold text-brand-700 hover:text-brand-900">Clear selection</button>
                </div>
              ) : (
                <p>No workbook selected yet.</p>
              )}
            </div>
          </Card>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => file && onImport(file)} disabled={!file || importing}>
            <Upload size={16} /> {importing ? "Importing..." : "Import Excel"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function SurveyWorkbookImportResultDialog({
  result,
  onClose,
}: {
  result?: SurveyWorkbookImportSummary;
  onClose: () => void;
}) {
  if (!result) return null;

  const totalRows = result.total_rows_processed ?? ((result.created ?? 0) + (result.updated ?? 0) + (result.skipped ?? 0) + (result.failed ?? 0));
  const created = result.created ?? result.rows_imported ?? 0;
  const updated = result.updated ?? 0;
  const skipped = result.skipped ?? result.rows_skipped ?? 0;
  const failed = result.failed ?? result.errors.length;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 backdrop-blur-sm">
      <Card className="w-full max-w-3xl rounded-xl border-slate-200 p-4 shadow-sm">
        <h2 className="text-base font-black text-brand-900">Excel import complete</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          <div className="rounded-lg bg-brand-50 p-3"><p className="text-[10px] font-black uppercase text-slate-400">Rows</p><p className="text-xl font-black text-brand-900">{totalRows}</p></div>
          <div className="rounded-lg bg-emerald-50 p-3"><p className="text-[10px] font-black uppercase text-slate-400">Created</p><p className="text-xl font-black text-emerald-700">{created}</p></div>
          <div className="rounded-lg bg-sky-50 p-3"><p className="text-[10px] font-black uppercase text-slate-400">Updated</p><p className="text-xl font-black text-sky-700">{updated}</p></div>
          <div className="rounded-lg bg-amber-50 p-3"><p className="text-[10px] font-black uppercase text-slate-400">Skipped</p><p className="text-xl font-black text-amber-700">{skipped}</p></div>
          <div className="rounded-lg bg-rose-50 p-3"><p className="text-[10px] font-black uppercase text-slate-400">Failed</p><p className="text-xl font-black text-rose-700">{failed}</p></div>
        </div>
        {result.errors.length > 0 ? (
          <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="p-2">Sheet</th>
                  <th className="p-2">Row</th>
                  <th className="p-2">Field</th>
                  <th className="p-2">Error</th>
                </tr>
              </thead>
              <tbody>
                {result.errors.map((error, index) => (
                  <tr key={`${error.sheet ?? "sheet"}:${error.row ?? "row"}:${error.field ?? "field"}:${index}`} className="border-t border-slate-100">
                    <td className="p-2">{error.sheet ?? "-"}</td>
                    <td className="p-2">{error.row ?? "-"}</td>
                    <td className="p-2">{error.field ?? "-"}</td>
                    <td className="p-2 text-rose-700">{error.error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end">
          <Button onClick={onClose}>Close</Button>
        </div>
      </Card>
    </div>
  );
}
