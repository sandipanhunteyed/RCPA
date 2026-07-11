"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { downloadMasterFile, fetchMasterImportMetadata } from "@/lib/api";
import type { MasterImportMetadata, MasterImportResult } from "@/types/master";

export function MasterImportDialog({
  master,
  open,
  mode,
  onClose,
  onImport,
}: {
  master: string;
  open: boolean;
  mode: "sample" | "import";
  onClose: () => void;
  onImport: (file: File) => Promise<MasterImportResult | void> | MasterImportResult | void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const metadata = useQuery({
    queryKey: ["master-import-metadata", master],
    queryFn: () => fetchMasterImportMetadata(master),
    enabled: open,
  });

  useEffect(() => {
    if (!open) {
      setFile(null);
      setIsSubmitting(false);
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

  const submit = async () => {
    if (!file) return;
    try {
      setIsSubmitting(true);
      await onImport(file);
      onClose();
    } catch (error) {
      toast({ title: "Import failed", description: error instanceof Error ? error.message : "Please try again.", tone: "error" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 py-8">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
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

        <div className="grid gap-5 overflow-y-auto p-6 lg:grid-cols-[1.15fr_0.85fr]">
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
            <Card className={`rounded-2xl p-5 shadow-sm ${mode === "import" ? "ring-2 ring-brand-200" : ""}`}>
              <h3 className="text-base font-black text-brand-900">Choose File</h3>
              <p className="mt-1 text-sm text-slate-500">Upload a CSV file that matches the downloaded template. Excel exports should be saved back as UTF-8 CSV before import.</p>
              <label className="mt-4 flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center transition hover:border-brand-200 hover:bg-brand-50/40">
                <Upload size={20} className="text-brand-700" />
                <span className="mt-3 text-sm font-bold text-slate-800">Drag and drop CSV here or choose a file</span>
                <span className="mt-1 text-xs text-slate-500">Only `.csv` files are accepted in this workflow.</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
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
                  <p>No CSV file selected yet.</p>
                )}
              </div>
            </Card>

            <Card className="rounded-2xl p-5 shadow-sm">
              <h3 className="text-base font-black text-brand-900">Import readiness</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>• Template download remains available for every master.</li>
                <li>• Import and export endpoints remain unchanged.</li>
                <li>• Detailed preview and row-level validation will appear here after file review.</li>
              </ul>
            </Card>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={!file || isSubmitting || metadata.isLoading}>
            <Upload size={16} /> {isSubmitting ? "Importing..." : file ? `Import ${displayName}` : "Choose a file to import"}
          </Button>
        </div>
      </div>
    </div>
  );
}
