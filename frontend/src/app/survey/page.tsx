"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Plus, ShieldCheck, Upload, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { DynamicSurveyForm } from "@/components/survey/DynamicSurveyForm";
import { ProductTabs } from "@/components/survey/ProductTabs";
import { SurveyEntryCard } from "@/components/survey/SurveyEntryCard";
import { SurveyProgressCard } from "@/components/survey/SurveyProgressCard";
import { StickySurveyActions } from "@/components/survey/StickySurveyActions";
import { LegacyBadge } from "@/components/shared/LegacyBadge";
import { api, downloadExport, getToken, pageUrl } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import type { Page, Product } from "@/types/master";
import type { SurveyEntry, SurveyValue } from "@/types/survey";
import type { SurveyTemplate } from "@/types/template";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api";

type ImportSummary = { products_processed: number; rows_imported: number; rows_skipped: number; errors: { sheet?: string; row?: number | null; error: string }[] };

function SurveyImportDialog({
  open,
  importing,
  onClose,
  onDownloadTemplate,
  onImport,
}: {
  open: boolean;
  importing: boolean;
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
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 py-8 dark:bg-black/60">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft dark:border-line dark:bg-surface dark:shadow-none">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <h2 className="text-xl font-black text-brand-900">Import Field Survey Workbook</h2>
            <p className="mt-1 text-sm text-slate-500">Upload the fixed RCPA Excel workbook format. Download the sample from inside this dialog if you need the exact structure.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800" aria-label="Close survey import dialog">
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
              <li className="flex gap-2"><span className="mt-1 text-brand-600">?</span><span>Blank rows are ignored. Master records are upserted automatically during import.</span></li>
              <li className="flex gap-2"><span className="mt-1 text-brand-600">?</span><span>Use the sample workbook below if you want the exact sheet format before importing your file.</span></li>
            </ul>
            <div className="mt-5 rounded-xl border border-white/70 bg-white/80 p-4 dark:border-line dark:bg-surface/80">
              <h4 className="text-sm font-black text-brand-900">Download template</h4>
              <p className="mt-1 text-sm text-slate-500">Filename: rcpa-import-sample.xlsx</p>
              <Button className="mt-3" variant="secondary" onClick={onDownloadTemplate}><Download size={16} /> Download Sample Workbook</Button>
            </div>
          </Card>
          <Card className="rounded-2xl p-5 shadow-sm ring-2 ring-brand-200">
            <h3 className="text-base font-black text-brand-900">Choose File</h3>
            <p className="mt-1 text-sm text-slate-500">Select an `.xlsx` or `.xlsm` workbook that follows the RCPA company sheet format.</p>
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
          <Button onClick={() => file && onImport(file)} disabled={!file || importing}><Upload size={16} /> {importing ? "Importing..." : "Import Excel"}</Button>
        </div>
      </div>
    </div>
  );
}

async function downloadWorkbook(path: string, filename: string) {
  const token = getToken();
  const response = await fetch(`${API_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error("Download failed");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function ImportResultDialog({ result, onClose }: { result?: ImportSummary; onClose: () => void }) {
  if (!result) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 backdrop-blur-sm">
      <Card className="w-full max-w-xl rounded-xl border-slate-200 p-4 shadow-sm">
        <h2 className="text-base font-black text-brand-900">Excel import complete</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <div className="rounded-lg bg-brand-50 p-3"><p className="text-[10px] font-black uppercase text-slate-400">Products</p><p className="text-xl font-black text-brand-900">{result.products_processed}</p></div>
          <div className="rounded-lg bg-emerald-50 p-3"><p className="text-[10px] font-black uppercase text-slate-400">Imported</p><p className="text-xl font-black text-emerald-700">{result.rows_imported}</p></div>
          <div className="rounded-lg bg-amber-50 p-3"><p className="text-[10px] font-black uppercase text-slate-400">Skipped</p><p className="text-xl font-black text-amber-700">{result.rows_skipped}</p></div>
        </div>
        {result.errors.length > 0 && <div className="mt-3 max-h-52 overflow-auto rounded-lg border border-slate-200"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-[10px] uppercase text-slate-400"><tr><th className="p-2">Sheet</th><th className="p-2">Row</th><th className="p-2">Error</th></tr></thead><tbody>{result.errors.map((error, index) => <tr key={index} className="border-t border-slate-100"><td className="p-2">{error.sheet ?? "-"}</td><td className="p-2">{error.row ?? "-"}</td><td className="p-2 text-rose-700">{error.error}</td></tr>)}</tbody></table></div>}
        <div className="mt-4 flex justify-end"><Button onClick={onClose}>Close</Button></div>
      </Card>
    </div>
  );
}

export default function SurveyPage() {
  const qc = useQueryClient();
  const [productId, setProductId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [importResult, setImportResult] = useState<ImportSummary>();
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<Page<Product>>("/products?size=100") });
  const productItems = useMemo(() => normalizeApiList<Product>(products.data), [products.data]);
  const activeProduct = productId ?? productItems[0]?.id;
  const templates = useQuery({ queryKey: ["templates", activeProduct], enabled: !!activeProduct, queryFn: () => api<Page<SurveyTemplate>>(pageUrl("/survey-templates", { product_id: activeProduct, size: 1 })) });
  const allEntries = useQuery({ queryKey: ["entries", "all"], queryFn: () => api<Page<SurveyEntry>>("/survey-entries?size=200") });
  const entryItems = useMemo(() => normalizeApiList<SurveyEntry>(allEntries.data), [allEntries.data]);
  const templateItems = useMemo(() => normalizeApiList<SurveyTemplate>(templates.data), [templates.data]);
  const entries = useMemo(() => entryItems.filter((entry) => entry.product_id === activeProduct), [entryItems, activeProduct]);
  const template = templateItems[0];
  const counts = useMemo(() => Object.fromEntries(productItems.map((p) => {
    const productEntries = entryItems.filter((e) => e.product_id === p.id).length;
    const target = p.id === activeProduct ? template?.target_count ?? 40 : 40;
    return [p.id, `${productEntries}/${target}`];
  })), [productItems, entryItems, activeProduct, template]);
  const save = useMutation({
    mutationFn: (payload: { values: SurveyValue[]; submit?: boolean }) => api<SurveyEntry>("/survey-entries", { method: "POST", body: JSON.stringify({ product_id: activeProduct, template_id: template?.id, status: payload.submit ? "submitted" : "draft", values: payload.values }) }),
    onSuccess: () => { setAdding(false); qc.invalidateQueries({ queryKey: ["entries"] }); toast({ title: "Entry saved", description: "Survey record and mapped masters were updated.", tone: "success" }); },
    onError: (error) => toast({ title: "Could not save entry", description: error instanceof Error ? error.message : "Please check the form and try again.", tone: "error" })
  });
  const importExcel = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const token = getToken();
      const response = await fetch(`${API_URL}/exports/survey-entries.import.xlsx`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: formData });
      if (!response.ok) throw new Error("Import failed");
      return response.json() as Promise<ImportSummary>;
    },
    onSuccess: (result) => { setImportResult(result); qc.invalidateQueries({ queryKey: ["entries"] }); toast({ title: "Excel import complete", description: `${result.rows_imported} rows imported`, tone: "success" }); },
    onError: () => toast({ title: "Excel import failed", description: "Please upload the fixed RCPA workbook format.", tone: "error" })
  });
  const exportActive = () => downloadExport("xlsx", {}).then(() => toast({ title: "Export started", description: "RCPA workbook with one sheet per product is downloading.", tone: "success" }));
  const sample = () => downloadWorkbook("/exports/survey-entries.sample.xlsx", "rcpa-import-sample.xlsx").then(() => toast({ title: "Sample downloaded", tone: "success" })).catch(() => toast({ title: "Sample download failed", tone: "error" }));

  return (
    <AppShell>
      <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-black text-brand-700"><ShieldCheck size={12} /> Field workflow</div>
            <LegacyBadge />
          </div>
          <h2 className="mt-1 text-lg font-black tracking-tight text-brand-900 sm:text-xl">Medical RCPA Survey</h2>
          <p className="text-sm text-slate-500">Retailer, competitor, doctor and hospital capture with Excel-compatible import/export.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-9 px-3" variant="secondary" onClick={() => setImportDialogOpen(true)}><Upload size={14} /> Import Excel</Button>
          <Button className="min-h-9 px-3" variant="secondary" onClick={exportActive}><Download size={14} /> Export Excel</Button>
          <Button className="min-h-9 px-3" onClick={() => setAdding(true)}><Plus size={14} /> Add Entry</Button>
        </div>
      </div>
      <ProductTabs products={productItems} activeId={activeProduct} counts={counts} onChange={setProductId} />
      <div className="mb-3 grid gap-3 lg:grid-cols-[280px_1fr] lg:items-start">
        <SurveyProgressCard label="Current product progress" count={entries.length} target={template?.target_count ?? 40} />
        <div className="grid gap-2 sm:grid-cols-3">
          <Card className="rounded-xl border-slate-200 bg-white px-3 py-2.5 shadow-sm dark:bg-surface dark:shadow-none"><p className="text-[10px] font-black uppercase tracking-wide text-slate-400">Template</p><p className="mt-1 text-sm font-black text-brand-900">{template?.name ?? "Loading"}</p></Card>
          <Card className="rounded-xl border-slate-200 bg-white px-3 py-2.5 shadow-sm dark:bg-surface dark:shadow-none"><p className="text-[10px] font-black uppercase tracking-wide text-slate-400">Sections</p><p className="mt-1 text-sm font-black text-brand-900">Retail, Pricing, Doctor, Hospital</p></Card>
          <Card className="rounded-xl border-slate-200 bg-white px-3 py-2.5 shadow-sm dark:bg-surface dark:shadow-none"><p className="text-[10px] font-black uppercase tracking-wide text-slate-400">Workbook</p><p className="mt-1 text-sm font-black text-emerald-700">4 product sheets</p></Card>
        </div>
      </div>
      {adding && template ? <DynamicSurveyForm fields={template.fields} onSave={async (values, submit) => { await save.mutateAsync({ values, submit }); }} /> : null}
      <div className="mt-3 grid gap-2.5">
        {allEntries.isLoading && Array.from({ length: 3 }).map((_, i) => <Card key={i} className="h-24 rounded-xl border-slate-200 bg-white shadow-sm skeleton dark:bg-surface dark:shadow-none" />)}
        {entries.map((entry) => <SurveyEntryCard key={entry.id} entry={entry} />)}
        {!allEntries.isLoading && !entries.length && <Card className="rounded-xl border-slate-200 p-8 text-center shadow-sm"><div className="mx-auto grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-700"><Plus size={18} /></div><h2 className="mt-3 text-base font-black text-brand-900">No entries for this product yet</h2><p className="mx-auto mt-1 max-w-md text-sm text-slate-500">Add Entry opens the same form-based survey flow and keeps historical values intact.</p></Card>}
      </div>
      <StickySurveyActions onAdd={() => setAdding(true)} onExport={exportActive} />
      <SurveyImportDialog
        open={importDialogOpen}
        importing={importExcel.isPending}
        onClose={() => setImportDialogOpen(false)}
        onDownloadTemplate={sample}
        onImport={(file) => importExcel.mutate(file, { onSuccess: () => setImportDialogOpen(false) })}
      />
      <ImportResultDialog result={importResult} onClose={() => setImportResult(undefined)} />
    </AppShell>
  );
}
