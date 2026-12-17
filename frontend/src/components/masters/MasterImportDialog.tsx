"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, SearchCheck, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { downloadMasterFile, fetchMasterImportMetadata, uploadMasterImport } from "@/lib/api";
import type { MasterImportMetadata, MasterImportResult } from "@/types/master";

export function MasterImportDialog({
  master,
  open,
  onClose,
  onImportSuccess,
}: {
  master: string;
  open: boolean;
  onClose: () => void;
  onImportSuccess?: (result: MasterImportResult) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<MasterImportResult | null>(null);

  const metadata = useQuery({
    queryKey: ["master-import-metadata", master],
    queryFn: () => fetchMasterImportMetadata(master),
    enabled: open,
  });

  const previewMutation = useMutation({
    mutationFn: (selected: File) => uploadMasterImport(master, "preview", selected),
    onSuccess: (result) => {
      setPreview(result);
      toast({ title: "Preview ready", description: `${result.valid_rows ?? 0} valid rows analysed`, tone: "success" });
    },
    onError: (error) => toast({ title: "Preview failed", description: error instanceof Error ? error.message : "Please review the CSV file.", tone: "error" }),
  });

  const commitMutation = useMutation({
    mutationFn: (selected: File) => uploadMasterImport(master, "commit", selected, preview?.preview_token),
    onSuccess: (result) => {
      onImportSuccess?.(result);
      toast({ title: "Import complete", description: `${result.created ?? 0} created, ${result.updated ?? 0} updated`, tone: "success" });
      onClose();
    },
    onError: (error) => toast({ title: "Import failed", description: error instanceof Error ? error.message : "Please review the CSV and try again.", tone: "error" }),
  });

  useEffect(() => {
    if (!open) {
      setFile(null);
      setPreview(null);
      previewMutation.reset();
      commitMutation.reset();
    }
  }, [open]);

  const sections = useMemo(() => {
    const payload = metadata.data;
    if (!payload) return [] as Array<{ title: string; items: string[] }>;
    return [
      { title: "Required fields", items: payload.required_headers },
      { title: "Optional fields", items: payload.optional_headers },
      { title: "Validation rules", items: payload.validation_rules },
      { title: "Uniqueness and update behavior", items: [...payload.unique_fields.map((field) => `${field} is treated as a unique business key when supplied.`), ...payload.import_behavior] },
      { title: "Relation fields", items: payload.relation_fields },
      { title: "Example notes", items: payload.example_notes },
    ].filter((section) => section.items.length > 0);
  }, [metadata.data]);

  if (!open) return null;

  const displayName = metadata.data?.display_name ?? master.replace(/s$/, "");
  const title = `Import ${displayName}${displayName.endsWith("s") ? "" : "s"} from CSV`;
  const canCommit = Boolean(file && preview?.preview_token && preview && (preview.failed ?? 0) === 0 && (preview.errors?.length ?? 0) === 0);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 py-8">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <h2 className="text-xl font-black text-brand-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-500">
              Review the CSV structure, validation rules, and update behavior before importing {displayName.toLowerCase()} records.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800" aria-label="Close import dialog">
            <X size={16} />
          </button>
        </div>

        <div className="grid gap-5 overflow-y-auto p-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-4">
            <Card className="rounded-2xl border-brand-100 bg-brand-50/60 p-5 shadow-sm">
              <div className="flex items-center gap-2 text-brand-900">
                <FileSpreadsheet size={18} />
                <h3 className="text-base font-black">Instructions</h3>
              </div>
              <p className="mt-3 text-sm text-slate-600">
                Your CSV must use the exact template headers in the same order. Review the notes below before choosing a file.
              </p>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {sections.map((section) => (
                  <div key={section.title} className="rounded-xl border border-white/70 bg-white/80 p-4">
                    <h4 className="text-sm font-black text-brand-900">{section.title}</h4>
                    <ul className="mt-2 space-y-1 text-sm text-slate-600">
                      {section.items.map((item) => (
                        <li key={item} className="flex gap-2"><span className="mt-1 text-brand-600">•</span><span>{item}</span></li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="rounded-2xl p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-brand-900">Download CSV Template</h3>
                  <p className="mt-1 text-sm text-slate-500">Filename: {metadata.data?.sample_filename ?? `${master}_sample.csv`}</p>
                </div>
                <Button
                  variant="secondary"
                  onClick={() => downloadMasterFile(master, "sample").then(() => toast({ title: "Template downloaded", tone: "success" })).catch(() => toast({ title: "Template download failed", tone: "error" }))}
                >
                  <Download size={16} /> Download Template
                </Button>
              </div>
              <details className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
                <summary className="cursor-pointer text-sm font-bold text-slate-700">Accepted headers</summary>
                <code className="mt-3 block whitespace-pre-wrap break-all text-xs text-slate-600">{(metadata.data?.accepted_headers ?? []).join(", ")}</code>
              </details>
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="rounded-2xl p-5 shadow-sm ring-2 ring-brand-200">
              <h3 className="text-base font-black text-brand-900">Choose File</h3>
              <p className="mt-1 text-sm text-slate-500">Upload a CSV or Excel (.xlsx) file that matches the downloaded template.</p>
              <label className="mt-4 flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center transition hover:border-brand-200 hover:bg-brand-50/40">
                <Upload size={20} className="text-brand-700" />
                <span className="mt-3 text-sm font-bold text-slate-800">Drag and drop CSV / Excel here or choose a file</span>
                <span className="mt-1 text-xs text-slate-500">Both `.csv` and `.xlsx` files are accepted.</span>
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                  onChange={(event) => {
                    const nextFile = event.target.files?.[0] ?? null;
                    setFile(nextFile);
                    setPreview(null);
                    event.target.value = "";
                  }}
                />
              </label>
              <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-600">
                {file ? (
                  <div className="space-y-1">
                    <p className="font-bold text-slate-800">{file.name}</p>
                    <p>{(file.size / 1024).toFixed(1)} KB</p>
                    <button type="button" onClick={() => { setFile(null); setPreview(null); }} className="text-sm font-bold text-brand-700 hover:text-brand-900">Clear selection</button>
                  </div>
                ) : (
                  <p>No CSV file selected yet.</p>
                )}
              </div>
            </Card>

            <Card className="rounded-2xl p-5 shadow-sm">
              <div className="flex items-center gap-2 text-brand-900">
                <SearchCheck size={18} />
                <h3 className="text-base font-black">Preview Import</h3>
              </div>
              {preview ? (
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                    {[
                      ["Total rows", preview.total_rows ?? 0],
                      ["Valid rows", preview.valid_rows ?? 0],
                      ["Create", preview.created ?? 0],
                      ["Update", preview.updated ?? 0],
                      ["Skipped", preview.skipped ?? 0],
                      ["Failed", preview.failed ?? 0],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                        <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">{label}</p>
                        <p className="mt-1 text-lg font-black text-brand-900">{value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                    <p className="text-sm font-black text-brand-900">Row-level errors</p>
                    {preview.errors?.length ? (
                      <ul className="mt-2 space-y-2 text-sm text-slate-600">
                        {preview.errors.map((error, index) => (
                          <li key={`${error.row}-${error.field}-${index}`} className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2">
                            Row {error.row} • {error.field}: {error.message}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-emerald-700">No blocking errors found in this preview.</p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">Run preview to validate headers, required fields, and row-level issues before importing.</p>
              )}
            </Card>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="secondary" onClick={() => file && previewMutation.mutate(file)} disabled={!file || previewMutation.isPending || commitMutation.isPending || metadata.isLoading}>
            <SearchCheck size={16} /> {previewMutation.isPending ? "Previewing..." : "Preview Import"}
          </Button>
          <Button variant="primary" onClick={() => file && commitMutation.mutate(file)} disabled={!canCommit || commitMutation.isPending}>
            <Upload size={16} /> {commitMutation.isPending ? "Importing..." : `Import ${preview?.valid_rows ?? 0} Records`}
          </Button>
        </div>
      </div>
    </div>
  );
}
