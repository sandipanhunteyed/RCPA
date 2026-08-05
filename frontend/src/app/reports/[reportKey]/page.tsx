"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BarChart3, Download, Eye, FileSpreadsheet, Filter, RotateCcw, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { api, downloadBinary, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";
import type { ReportResult } from "@/types/report";

type OptionRecord = { id: string; name: string; area?: string };
type ExportFormat = "csv" | "xlsx" | "pdf";

const formatCopy: Record<ExportFormat, { label: string; endpoint: string; description: string }> = {
  csv: {
    label: "CSV",
    endpoint: "export.csv",
    description: "Best for Excel users who want a flat data extract for sorting, formulas, or email sharing.",
  },
  xlsx: {
    label: "XLSX",
    endpoint: "export.xlsx",
    description: "Keeps the report in a richer spreadsheet format for office review and presentation-ready sheets.",
  },
  pdf: {
    label: "PDF",
    endpoint: "export.pdf",
    description: "Creates a locked snapshot of the current report for sharing, printing, and compliance records.",
  },
};

function formatValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "string") {
    const asDate = Date.parse(value);
    if (!Number.isNaN(asDate) && value.includes("T")) {
      return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(asDate));
    }
    return value;
  }
  return String(value);
}

/** Rows may carry entity IDs (order_id, visit_id) that are never rendered as their own column
 * (no raw UUIDs shown), used only to link the row's reference/name cell to the existing detail
 * page for that entity -- Order and Retailer Visit detail pages already exist, this is not a
 * new drill-down screen. */
function rowLinkFor(row: Record<string, unknown>): string | undefined {
  if (typeof row.order_id === "string" && row.order_id) return `/orders/${row.order_id}`;
  if (typeof row.visit_id === "string" && row.visit_id) return `/retailer-visits/${row.visit_id}`;
  return undefined;
}

/** The first non-blank column is treated as the row's identity for drill-down link purposes
 * (Order Reference, Visit Reference, Product, Doctor, ...) -- whatever the report's own column
 * order already leads with. */
function isIdentityColumnIndex(index: number) {
  return index === 0;
}

function ExportPreviewDialog({
  open,
  format,
  report,
  filters,
  onClose,
  onSelectFormat,
  onDownload,
}: {
  open: boolean;
  format?: ExportFormat;
  report?: ReportResult;
  filters: Record<string, string>;
  onClose: () => void;
  onSelectFormat: (format: ExportFormat) => void;
  onDownload: (format: ExportFormat) => void;
}) {
  if (!open || !format || !report) return null;
  const previewRows = report.rows.slice(0, 8);
  const activeFilters = Object.entries(filters).filter(([, value]) => value);
  const copy = formatCopy[format];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/40 px-4 py-6 backdrop-blur-sm dark:bg-black/60">
      <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-white/80 bg-white shadow-soft dark:border-line dark:bg-surface-elevated dark:shadow-none">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-5 dark:border-line">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><Eye size={14} /> Export preview</div>
            <h3 className="mt-3 text-2xl font-black text-brand-900">{report.title} ? {copy.label}</h3>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">{copy.description}</p>
          </div>
          <Button variant="secondary" onClick={onClose}><X size={16} /> Close</Button>
        </div>

        <div className="grid gap-4 overflow-y-auto p-5 xl:grid-cols-[320px_1fr]">
          <div className="space-y-4">
            <Card className="p-4">
              <p className="text-xs font-black uppercase tracking-wide text-slate-400">Export format</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(Object.keys(formatCopy) as ExportFormat[]).map((item) => (
                  <button
                    key={item}
                    onClick={() => onSelectFormat(item)}
                    className={`rounded-xl border px-3 py-2 text-sm font-black transition ${item === format ? "border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-900/60 dark:bg-brand-950/50 dark:text-brand-200" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-line dark:bg-surface dark:hover:bg-surface-muted"}`}
                  >
                    {formatCopy[item].label}
                  </button>
                ))}
              </div>
              <p className="mt-3 text-xs text-slate-500">Preview is based on the live report currently on screen. Download will export the same filtered report from the backend.</p>
            </Card>

            <Card className="p-4">
              <p className="text-xs font-black uppercase tracking-wide text-slate-400">Applied filters</p>
              {activeFilters.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {activeFilters.map(([key, value]) => (
                    <span key={key} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                      {key.replaceAll("_", " ")}: {value}
                    </span>
                  ))}
                </div>
              ) : <p className="mt-3 text-sm text-slate-500">No filters applied. Full live report will be exported.</p>}
            </Card>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-1">
              {(report.summary_cards ?? []).map((card) => (
                <Card key={card.label} className="p-4">
                  <p className="text-xs font-black uppercase tracking-wide text-slate-400">{card.label}</p>
                  <p className="mt-2 text-2xl font-black text-brand-900">{card.value}</p>
                  {card.helper ? <p className="mt-2 text-sm text-slate-500">{card.helper}</p> : null}
                </Card>
              ))}
            </div>
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 p-4">
              <p className="section-title">Report preview</p>
              <p className="muted-copy mt-1">Showing {previewRows.length} of {report.total} rows before download.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 dark:bg-surface">
                  <tr>{report.columns.map((column) => <th key={column.key} className="p-4">{column.label}</th>)}</tr>
                </thead>
                <tbody>
                  {previewRows.map((row, index) => (
                    <tr key={index} className="border-t border-slate-100">
                      {report.columns.map((column) => <td key={column.key} className="p-4 align-top text-slate-700">{formatValue(row[column.key])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {report.total > previewRows.length ? <div className="border-t border-slate-100 px-4 py-3 text-sm text-slate-500">Only the first {previewRows.length} rows are shown in preview. The downloaded {copy.label} file will include the full filtered report.</div> : null}
          </Card>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur dark:border-line dark:bg-surface-elevated/95">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onDownload(format)}><Download size={16} /> Download {copy.label}</Button>
        </div>
      </div>
    </div>
  );
}

export default function ReportDetailPage() {
  const { reportKey } = useParams<{ reportKey: string }>();
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string>>({});
  const [previewFormat, setPreviewFormat] = useState<ExportFormat>();
  const report = useQuery({ queryKey: ["report", reportKey, appliedFilters], queryFn: () => api<ReportResult>(pageUrl(`/reports/${reportKey}`, appliedFilters)) });
  const products = useQuery({ queryKey: ["report-products"], queryFn: () => api<Page<OptionRecord>>("/products") });
  const users = useQuery({ queryKey: ["report-users"], queryFn: () => api<Page<OptionRecord>>("/users") });
  const territories = useQuery({ queryKey: ["report-territories"], queryFn: () => api<Page<OptionRecord>>("/territories") });
  const availableFilters = report.data?.available_filters ?? [];

  const selects = useMemo(() => ({
    product_id: products.data?.items ?? [],
    user_id: users.data?.items ?? [],
    territory_id: territories.data?.items ?? [],
  }), [products.data, users.data, territories.data]);

  async function startDownload(format: ExportFormat) {
    try {
      await downloadBinary(`/reports/${reportKey}/${formatCopy[format].endpoint}`, `${reportKey}.${format}`, appliedFilters);
      toast({ title: `${formatCopy[format].label} download started`, tone: "success" });
      setPreviewFormat(undefined);
    } catch (error) {
      toast({ title: `Could not export ${formatCopy[format].label}`, description: error instanceof Error ? error.message : "Please try again.", tone: "error" });
    }
  }

  return (
    <AppShell>
      <PageHeader
        title={report.data?.title ?? "Loading report..."}
        description={report.data?.description ?? "Fetching live business data."}
        meta={
          <>
            <Link href="/reports" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-brand-700 dark:text-ink-muted dark:hover:text-brand-300"><ArrowLeft size={14} /> Back to Reports</Link>
            <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700 dark:bg-brand-950/50 dark:text-brand-200"><BarChart3 size={14} /> {report.data?.category ?? "Report"}</div>
          </>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => { setFilters({}); setAppliedFilters({}); }}><RotateCcw size={16} /> Reset</Button>
            <Button variant="secondary" disabled={!report.data} onClick={() => setPreviewFormat("pdf")}><Eye size={16} /> Preview PDF</Button>
            <Button variant="secondary" disabled={!report.data} onClick={() => setPreviewFormat("xlsx")}><FileSpreadsheet size={16} /> Preview XLSX</Button>
            <Button variant="secondary" disabled={!report.data} onClick={() => setPreviewFormat("csv")}><Download size={16} /> Preview CSV</Button>
          </>
        }
      />

      <Card className="mb-5 p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-black text-brand-900"><Filter size={15} /> Filters</div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {availableFilters.includes("search") ? <input className="h-10" placeholder="Search this report" value={filters.search ?? ""} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} /> : null}
          {availableFilters.includes("date_from") ? <input className="h-10" type="date" value={filters.date_from ?? ""} onChange={(event) => setFilters((current) => ({ ...current, date_from: event.target.value }))} /> : null}
          {availableFilters.includes("date_to") ? <input className="h-10" type="date" value={filters.date_to ?? ""} onChange={(event) => setFilters((current) => ({ ...current, date_to: event.target.value }))} /> : null}
          {availableFilters.includes("status") ? <select className="h-10" value={filters.status ?? ""} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}><option value="">All statuses</option><option value="draft">Draft</option><option value="submitted">Submitted</option><option value="archived">Archived</option></select> : null}
          {(["product_id", "user_id", "territory_id"] as const).map((key) => availableFilters.includes(key) ? <select key={key} className="h-10" value={filters[key] ?? ""} onChange={(event) => setFilters((current) => ({ ...current, [key]: event.target.value }))}><option value="">{key.replaceAll("_", " ")}</option>{selects[key].map((item) => <option key={item.id} value={item.id}>{item.name ?? item.area ?? "Unknown"}</option>)}</select> : null)}
        </div>
        <div className="mt-4 flex justify-end">
          <Button onClick={() => setAppliedFilters(Object.fromEntries(Object.entries(filters).filter(([, value]) => value)))}>Apply Filters</Button>
        </div>
      </Card>

      <div className="mb-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {(report.data?.summary_cards ?? []).map((card) => <Card key={card.label} className="p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-400">{card.label}</p><p className="mt-2 text-2xl font-black text-brand-900">{card.value}</p>{card.helper ? <p className="mt-2 text-sm text-slate-500">{card.helper}</p> : null}</Card>)}
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 p-4">
          <p className="section-title">Live Results</p>
          <p className="muted-copy mt-1">Showing {report.data?.rows.length ?? 0} of {report.data?.total ?? 0} rows from the live database.</p>
        </div>
        {report.isLoading ? <div className="p-6"><LoadingState rows={5} /></div> : null}
        {report.isError ? <div className="p-6"><ErrorState description="Unable to load this report right now." onRetry={() => report.refetch()} /></div> : null}
        {report.data ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 dark:bg-surface">
                <tr>{report.data.columns.map((column) => <th key={column.key} className="p-4">{column.label}</th>)}</tr>
              </thead>
              <tbody>
                {report.data.rows.map((row, rowIndex) => {
                  const link = rowLinkFor(row);
                  return (
                    <tr key={rowIndex} className="border-t border-slate-100">
                      {report.data!.columns.map((column, columnIndex) =>
                        link && isIdentityColumnIndex(columnIndex) ? (
                          <td key={column.key} className="p-4 align-top">
                            <Link href={link} className="font-bold text-brand-700 underline hover:text-brand-900">{formatValue(row[column.key])}</Link>
                          </td>
                        ) : (
                          <td key={column.key} className="p-4 align-top text-slate-700">{formatValue(row[column.key])}</td>
                        ),
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>

      <ExportPreviewDialog
        open={Boolean(previewFormat)}
        format={previewFormat}
        report={report.data}
        filters={appliedFilters}
        onClose={() => setPreviewFormat(undefined)}
        onSelectFormat={setPreviewFormat}
        onDownload={startDownload}
      />
    </AppShell>
  );
}
