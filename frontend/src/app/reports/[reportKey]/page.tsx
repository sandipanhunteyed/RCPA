"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BarChart3, Download, FileSpreadsheet, Filter, Printer, RotateCcw } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { api, downloadBinary, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";
import type { ReportResult } from "@/types/report";

type OptionRecord = { id: string; name: string; area?: string };

function formatValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string") {
    const asDate = Date.parse(value);
    if (!Number.isNaN(asDate) && value.includes("T")) {
      return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(asDate));
    }
    return value;
  }
  return String(value);
}

export default function ReportDetailPage() {
  const { reportKey } = useParams<{ reportKey: string }>();
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string>>({});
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

  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link href="/reports" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-brand-700"><ArrowLeft size={14} /> Back to Reports</Link>
          <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><BarChart3 size={14} /> {report.data?.category ?? "Report"}</div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">{report.data?.title ?? "Loading report..."}</h2>
          <p className="muted-copy">{report.data?.description ?? "Fetching live business data."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => { setFilters({}); setAppliedFilters({}); }}><RotateCcw size={16} /> Reset</Button>
          <Button variant="secondary" onClick={() => window.print()}><Printer size={16} /> Print / Save PDF</Button>
          <Button variant="secondary" onClick={() => downloadBinary(`/reports/${reportKey}/export.pdf`, `${reportKey}.pdf`, appliedFilters)}><Download size={16} /> Export PDF</Button>
          <Button variant="secondary" onClick={() => downloadBinary(`/reports/${reportKey}/export.xlsx`, `${reportKey}.xlsx`, appliedFilters)}><FileSpreadsheet size={16} /> Export XLSX</Button>
          <Button variant="secondary" onClick={() => downloadBinary(`/reports/${reportKey}/export.csv`, `${reportKey}.csv`, appliedFilters)}><Download size={16} /> Export CSV</Button>
        </div>
      </div>

      <Card className="mb-5 p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-black text-brand-900"><Filter size={15} /> Filters</div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {availableFilters.includes("search") ? <input className="h-10" placeholder="Search this report" value={filters.search ?? ""} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} /> : null}
          {availableFilters.includes("date_from") ? <input className="h-10" type="date" value={filters.date_from ?? ""} onChange={(event) => setFilters((current) => ({ ...current, date_from: event.target.value }))} /> : null}
          {availableFilters.includes("date_to") ? <input className="h-10" type="date" value={filters.date_to ?? ""} onChange={(event) => setFilters((current) => ({ ...current, date_to: event.target.value }))} /> : null}
          {availableFilters.includes("status") ? <select className="h-10" value={filters.status ?? ""} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}><option value="">All statuses</option><option value="draft">Draft</option><option value="submitted">Submitted</option><option value="archived">Archived</option></select> : null}
          {(["product_id", "user_id", "territory_id"] as const).map((key) => availableFilters.includes(key) ? <select key={key} className="h-10" value={filters[key] ?? ""} onChange={(event) => setFilters((current) => ({ ...current, [key]: event.target.value }))}><option value="">{key.replaceAll("_", " ")}</option>{selects[key].map((item) => <option key={item.id} value={item.id}>{item.name ?? item.area ?? item.id}</option>)}</select> : null)}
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
        {report.isLoading ? <div className="p-6 text-sm text-slate-500">Loading report data...</div> : null}
        {report.isError ? <div className="p-6 text-sm text-rose-600">Unable to load this report right now.</div> : null}
        {report.data ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400">
                <tr>{report.data.columns.map((column) => <th key={column.key} className="p-4">{column.label}</th>)}</tr>
              </thead>
              <tbody>
                {report.data.rows.map((row, index) => (
                  <tr key={index} className="border-t border-slate-100">
                    {report.data.columns.map((column) => <td key={column.key} className="p-4 align-top text-slate-700">{formatValue(row[column.key])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>
    </AppShell>
  );
}
