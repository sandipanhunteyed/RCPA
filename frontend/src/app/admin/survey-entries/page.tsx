"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Download, Eye, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PhoneActions } from "@/components/ui/PhoneActions";
import { LegacyBadge } from "@/components/shared/LegacyBadge";
import { api, downloadSurveyEntriesAdminExport, pageUrl } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import type { MasterRecord, Page } from "@/types/master";
import type { EntryStatus, SurveyEntry } from "@/types/survey";

const statuses: EntryStatus[] = ["draft", "submitted", "archived"];

function toneForStatus(status: EntryStatus) {
  if (status === "submitted") return "blue" as const;
  if (status === "archived") return "slate" as const;
  return "amber" as const;
}

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date).replace(",", "");
}

function valueOf(entry: SurveyEntry, keys: string[]) {
  const values = entry.values ?? [];
  for (const key of keys) {
    const match = values.find((item) => item.field_key === key);
    if (!match) continue;
    if (typeof match.value_text === "string" && match.value_text.trim()) return match.value_text;
    if (match.value_number !== null && match.value_number !== undefined) return String(match.value_number);
    if (match.value_json !== null && match.value_json !== undefined) {
      if (typeof match.value_json === "string") return match.value_json;
      return JSON.stringify(match.value_json);
    }
  }
  return "-";
}

function SurveyEntryDetailDrawer({ entry, onClose }: { entry?: SurveyEntry; onClose: () => void }) {
  if (!entry) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-sm dark:bg-black/60">
      <aside className="ml-auto h-full w-full max-w-2xl overflow-y-auto bg-white shadow-soft dark:bg-surface dark:shadow-none">
        <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-100 bg-white/95 p-5 backdrop-blur dark:border-line dark:bg-surface/95">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-black text-brand-900">{entry.display_reference ?? entry.id}</h2>
              <Badge tone={toneForStatus(entry.status)}>{entry.status}</Badge>
            </div>
            <p className="mt-1 text-sm text-slate-500">{entry.product_name ?? "Unknown product"} • {entry.template_name ?? "Template"}</p>
            <p className="mt-1 text-xs text-slate-500">Submitted by {entry.submitted_by_name ?? entry.submitted_by_email ?? "-"}</p>
          </div>
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </div>
        <div className="space-y-4 p-5">
          <Card className="rounded-xl border-slate-200 p-4 shadow-sm">
            <h3 className="text-sm font-black text-brand-900">Timeline</h3>
            <dl className="mt-3 grid gap-3 md:grid-cols-2">
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Created</dt><dd className="mt-1 font-semibold text-slate-700">{formatDateTime(entry.created_at)}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Submitted</dt><dd className="mt-1 font-semibold text-slate-700">{formatDateTime(entry.submitted_at)}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Updated</dt><dd className="mt-1 font-semibold text-slate-700">{formatDateTime(entry.updated_at)}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Archived</dt><dd className="mt-1 font-semibold text-slate-700">{formatDateTime(entry.archived_at)}</dd></div>
            </dl>
          </Card>

          <Card className="rounded-xl border-slate-200 p-4 shadow-sm">
            <h3 className="text-sm font-black text-brand-900">Retailer</h3>
            <dl className="mt-3 grid gap-3 md:grid-cols-2">
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Retailer</dt><dd className="mt-1 font-semibold text-slate-700">{entry.retailer_name ?? "-"}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Phone</dt><dd className="mt-1 font-semibold text-slate-700">{entry.retailer_phone ?? "-"}<PhoneActions phone={entry.retailer_phone} entityType="Retailer" entityName={entry.retailer_name ?? undefined} compact /></dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Area</dt><dd className="mt-1 font-semibold text-slate-700">{entry.area_name ?? "-"}</dd></div>
            </dl>
          </Card>

          <Card className="rounded-xl border-slate-200 p-4 shadow-sm">
            <h3 className="text-sm font-black text-brand-900">Competitors</h3>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <div className="rounded-lg border border-slate-100 p-3"><p className="text-[11px] font-bold uppercase text-slate-400">Competitor 1</p><p className="mt-1 font-semibold text-slate-700">{valueOf(entry, ["competitor_1"])}</p><p className="mt-1 text-sm text-slate-500">MRP: {valueOf(entry, ["mrp_1"])}</p></div>
              <div className="rounded-lg border border-slate-100 p-3"><p className="text-[11px] font-bold uppercase text-slate-400">Competitor 2</p><p className="mt-1 font-semibold text-slate-700">{valueOf(entry, ["competitor_2"])}</p><p className="mt-1 text-sm text-slate-500">MRP: {valueOf(entry, ["mrp_2"])}</p></div>
              <div className="rounded-lg border border-slate-100 p-3"><p className="text-[11px] font-bold uppercase text-slate-400">Competitor 3</p><p className="mt-1 font-semibold text-slate-700">{valueOf(entry, ["competitor_3"])}</p><p className="mt-1 text-sm text-slate-500">MRP: {valueOf(entry, ["mrp_3"])}</p></div>
            </div>
          </Card>

          <Card className="rounded-xl border-slate-200 p-4 shadow-sm">
            <h3 className="text-sm font-black text-brand-900">Doctor</h3>
            <dl className="mt-3 grid gap-3 md:grid-cols-2">
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Doctor</dt><dd className="mt-1 font-semibold text-slate-700">{entry.doctor_name ?? valueOf(entry, ["new_dr_name"])}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Doctor Code</dt><dd className="mt-1 font-semibold text-slate-700">{entry.doctor_code ?? valueOf(entry, ["doctor_code"])}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Phone</dt><dd className="mt-1 font-semibold text-slate-700">{entry.doctor_phone ?? valueOf(entry, ["doctor_phone"])}<PhoneActions phone={entry.doctor_phone ?? valueOf(entry, ["doctor_phone"])} entityType="Doctor" entityName={entry.doctor_name ?? undefined} compact /></dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Speciality</dt><dd className="mt-1 font-semibold text-slate-700">{valueOf(entry, ["speciality"])}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Degree</dt><dd className="mt-1 font-semibold text-slate-700">{valueOf(entry, ["degree"])}</dd></div>
            </dl>
          </Card>

          <Card className="rounded-xl border-slate-200 p-4 shadow-sm">
            <h3 className="text-sm font-black text-brand-900">Hospital / Clinic</h3>
            <dl className="mt-3 grid gap-3 md:grid-cols-2">
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Hospital / Clinic</dt><dd className="mt-1 font-semibold text-slate-700">{entry.hospital_name ?? valueOf(entry, ["hospital_clinic_name"])}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Phone</dt><dd className="mt-1 font-semibold text-slate-700">{valueOf(entry, ["hospital_phone"])}{valueOf(entry, ["hospital_phone"]) !== "-" && <PhoneActions phone={valueOf(entry, ["hospital_phone"])} entityType="Hospital" entityName={entry.hospital_name ?? undefined} compact />}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Area / City</dt><dd className="mt-1 font-semibold text-slate-700">{[entry.area_name, entry.city].filter(Boolean).join(", ") || "-"}</dd></div>
            </dl>
          </Card>

          <Card className="rounded-xl border-slate-200 p-4 shadow-sm">
            <h3 className="text-sm font-black text-brand-900">System</h3>
            <dl className="mt-3 grid gap-3 md:grid-cols-2">
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Template</dt><dd className="mt-1 font-semibold text-slate-700">{entry.template_name ?? "-"}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase text-slate-400">Fields</dt><dd className="mt-1 font-semibold text-slate-700">{entry.captured_fields_count ?? 0} / {entry.total_fields_count ?? 0}</dd></div>
              <div className="md:col-span-2"><dt className="text-[11px] font-bold uppercase text-slate-400">Technical ID</dt><dd className="mt-1 break-all text-sm text-slate-600">{entry.id}</dd></div>
            </dl>
          </Card>
        </div>
      </aside>
    </div>
  );
}

export default function SurveyEntriesPage() {
  const [statusFilter, setStatusFilter] = useState<EntryStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [productFilter, setProductFilter] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [retailerFilter, setRetailerFilter] = useState("");
  const [doctorFilter, setDoctorFilter] = useState("");
  const [areaFilter, setAreaFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [viewEntry, setViewEntry] = useState<SurveyEntry>();
  const qc = useQueryClient();

  const filterParams = useMemo(() => ({
    size: 200,
    search,
    status: statusFilter === "all" ? undefined : statusFilter,
    product_id: productFilter || undefined,
    user_id: userFilter || undefined,
    retailer: retailerFilter || undefined,
    doctor: doctorFilter || undefined,
    area: areaFilter || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
  }), [search, statusFilter, productFilter, userFilter, retailerFilter, doctorFilter, areaFilter, dateFrom, dateTo]);

  const exportFilters = useMemo(() => Object.fromEntries(Object.entries(filterParams).filter(([, value]) => value !== undefined && value !== "").map(([key, value]) => [key, String(value)])), [filterParams]);

  const entries = useQuery({ queryKey: ["all-entries", filterParams], queryFn: () => api<Page<SurveyEntry>>(pageUrl("/survey-entries", filterParams)) });
  const products = useQuery({ queryKey: ["entry-products"], queryFn: () => api<Page<MasterRecord>>("/products?size=200") });
  const users = useQuery({ queryKey: ["entry-users"], queryFn: () => api<Page<MasterRecord>>("/users?size=200") });
  const territories = useQuery({ queryKey: ["entry-territories"], queryFn: () => api<Page<MasterRecord>>("/territories?size=200") });
  const doctors = useQuery({ queryKey: ["entry-doctors"], queryFn: () => api<Page<MasterRecord>>("/doctors?size=200") });
  const retailers = useQuery({ queryKey: ["entry-retailers"], queryFn: () => api<Page<MasterRecord>>("/retailers?size=200") });

  const archiveMutation = useMutation({
    mutationFn: (payload: { id: string; status: EntryStatus }) => api<SurveyEntry>(`/survey-entries/${payload.id}`, { method: "PATCH", body: JSON.stringify({ status: payload.status }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["all-entries"] }); toast({ title: "Entry updated", tone: "success" }); },
    onError: (error) => toast({ title: "Could not update entry", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const rows = normalizeApiList<SurveyEntry>(entries.data);
  const counts = Object.fromEntries(statuses.map((status) => [status, rows.filter((entry) => entry.status === status).length]));

  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-1"><LegacyBadge /></div>
          <h2 className="text-2xl font-black tracking-tight text-brand-900">Survey Entries</h2>
          <p className="muted-copy">Browse draft, submitted, and archived RCPA records with business-ready context and detail views.</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() =>
              downloadSurveyEntriesAdminExport("csv", exportFilters)
                .then(() => toast({ title: "CSV export started", tone: "success" }))
                .catch((error) =>
                  toast({
                    title: "CSV export failed",
                    description: error instanceof Error ? error.message : "Please try again.",
                    tone: "error",
                  })
                )
            }
          ><Download size={16} /> CSV</Button>
          <Button
            variant="secondary"
            onClick={() =>
              downloadSurveyEntriesAdminExport("xlsx", exportFilters)
                .then(() => toast({ title: "XLSX export started", tone: "success" }))
                .catch((error) =>
                  toast({
                    title: "XLSX export failed",
                    description: error instanceof Error ? error.message : "Please try again.",
                    tone: "error",
                  })
                )
            }
          ><Download size={16} /> XLSX</Button>
        </div>
      </div>

      <div className="mb-4 grid gap-3 md:grid-cols-3">
        {statuses.map((status) => <Card key={status} className="p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-400">{status}</p><p className="mt-1 text-2xl font-black text-brand-900">{counts[status] ?? 0}</p></Card>)}
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setStatusFilter("all")} className={`rounded-xl px-3 py-2 text-sm font-bold ${statusFilter === "all" ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}>All</button>
              {statuses.map((status) => <button key={status} onClick={() => setStatusFilter(status)} className={`rounded-xl px-3 py-2 text-sm font-bold capitalize ${statusFilter === status ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}>{status}</button>)}
            </div>
            <div className="flex gap-2">
              <label className="relative min-w-[280px] normal-case tracking-normal"><Search className="absolute left-3 top-2.5 text-slate-400" size={16} /><input className="pl-9" placeholder="Search reference, product, retailer, doctor, phone or user" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
              <Button variant="secondary"><SlidersHorizontal size={16} /> Filters</Button>
            </div>
          </div>
          <div className="grid gap-2 md:grid-cols-4 xl:grid-cols-7">
            <select value={productFilter} onChange={(event) => setProductFilter(event.target.value)}><option value="">All products</option>{normalizeApiList<MasterRecord>(products.data).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            <select value={userFilter} onChange={(event) => setUserFilter(event.target.value)}><option value="">All users</option>{normalizeApiList<MasterRecord>(users.data).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            <select value={retailerFilter} onChange={(event) => setRetailerFilter(event.target.value)}><option value="">All retailers</option>{normalizeApiList<MasterRecord>(retailers.data).map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select>
            <select value={doctorFilter} onChange={(event) => setDoctorFilter(event.target.value)}><option value="">All doctors</option>{normalizeApiList<MasterRecord>(doctors.data).map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select>
            <select value={areaFilter} onChange={(event) => setAreaFilter(event.target.value)}><option value="">All areas</option>{normalizeApiList<MasterRecord>(territories.data).map((item) => <option key={item.id} value={String(item.area ?? item.name)}>{String(item.area ?? item.name)}</option>)}</select>
            <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
            <input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm dark:bg-surface">
              <tr>
                <th className="p-4">Reference</th>
                <th className="p-4">Product</th>
                <th className="p-4">Retailer</th>
                <th className="hidden p-4 lg:table-cell">Retailer Phone</th>
                <th className="p-4">Doctor</th>
                <th className="hidden p-4 xl:table-cell">Doctor Code</th>
                <th className="hidden p-4 xl:table-cell">Doctor Phone</th>
                <th className="hidden p-4 lg:table-cell">Area</th>
                <th className="hidden p-4 xl:table-cell">Submitted By</th>
                <th className="p-4">Submitted At</th>
                <th className="p-4">Status</th>
                <th className="hidden p-4 md:table-cell">Fields</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((entry) => (
                <tr key={entry.id} className="border-t border-slate-100 hover:bg-brand-50/40">
                  <td className="p-4"><p className="font-black text-slate-900">{entry.display_reference ?? entry.reference_code ?? entry.id}</p><p className="text-xs text-slate-500">{entry.template_name ?? "Survey template"}</p></td>
                  <td className="p-4 font-semibold text-slate-700">{entry.product_name ?? "-"}</td>
                  <td className="p-4"><p className="font-semibold text-slate-800">{entry.retailer_name ?? "-"}</p>{entry.retailer_phone && <PhoneActions phone={entry.retailer_phone} entityType="Retailer" entityName={entry.retailer_name ?? undefined} compact />}<p className="text-xs text-slate-500 lg:hidden">{entry.area_name ?? "-"}</p></td>
                  <td className="hidden p-4 lg:table-cell text-slate-600">{entry.retailer_phone ?? "-"}</td>
                  <td className="p-4"><p className="font-semibold text-slate-800">{entry.doctor_name ?? "-"}</p>{(entry.doctor_phone ?? valueOf(entry, ["doctor_phone"])) !== "-" && <PhoneActions phone={entry.doctor_phone ?? valueOf(entry, ["doctor_phone"])} entityType="Doctor" entityName={entry.doctor_name ?? undefined} compact />}<p className="text-xs text-slate-500 xl:hidden">{entry.doctor_code ?? entry.doctor_phone ?? "-"}</p></td>
                  <td className="hidden p-4 xl:table-cell text-slate-600">{entry.doctor_code ?? "-"}</td>
                  <td className="hidden p-4 xl:table-cell text-slate-600">{entry.doctor_phone ?? "-"}</td>
                  <td className="hidden p-4 lg:table-cell text-slate-600">{entry.area_name ?? "-"}</td>
                  <td className="hidden p-4 xl:table-cell text-slate-600">{entry.submitted_by_name ?? entry.submitted_by_email ?? "-"}</td>
                  <td className="p-4 text-slate-600">{formatDateTime(entry.submitted_at ?? entry.updated_at)}</td>
                  <td className="p-4"><Badge tone={toneForStatus(entry.status)}>{entry.status}</Badge></td>
                  <td className="hidden p-4 md:table-cell font-bold text-slate-700">{entry.captured_fields_count ?? 0} / {entry.total_fields_count ?? 0}</td>
                  <td className="p-4">
                    <div className="flex justify-end gap-2">
                      <Button variant="secondary" onClick={() => setViewEntry(entry)}><Eye size={15} /> View</Button>
                      {entry.status !== "archived" ? <Button variant="secondary" onClick={() => archiveMutation.mutate({ id: entry.id, status: "archived" })}><Archive size={15} /> Archive</Button> : <Button variant="secondary" onClick={() => archiveMutation.mutate({ id: entry.id, status: "draft" })}><RotateCcw size={15} /> Restore</Button>}
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={13} className="p-12 text-center text-slate-500">No survey entries match the selected filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <SurveyEntryDetailDrawer entry={viewEntry} onClose={() => setViewEntry(undefined)} />
    </AppShell>
  );
}

