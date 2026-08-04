"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import { ClipboardList, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { StatusBadge } from "@/components/retailer-visits/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHelp } from "@/components/shared/PageHelp";
import { api, ApiError, pageUrl } from "@/lib/api";
import { fetchRetailerVisits } from "@/lib/retailerVisitApi";
import { useEmployees, useRetailers, useTerritories } from "@/lib/visitMasterOptions";
import type { MasterRecord, Page as PageType } from "@/types/master";
import type { RetailerVisitFilters, VisitStatus } from "@/types/retailerVisit";

const STATUSES: VisitStatus[] = ["draft", "checked_in", "in_progress", "submitted", "cancelled"];

const STATUS_LABELS: Record<VisitStatus, string> = {
  draft: "Draft",
  checked_in: "Checked In",
  in_progress: "In Progress",
  submitted: "Submitted",
  cancelled: "Cancelled",
};

function formatDate(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-GB");
}

function formatDateTime(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-GB");
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session has expired. Please sign in again.";
    if (error.status === 403) return "You do not have permission to view retailer visit entries.";
  }
  return "Could not load retailer visit entries. Please refresh and try again.";
}

/** Admin-facing browse-everything view of Retailer Visits -- mirrors the existing
 * Field Survey / Survey Entries split (a self-service capture page plus a separate
 * admin browsing page). Reuses the exact same /retailer-visits endpoint, filters and
 * detail page as the field-facing "Retailer Visits" section -- no backend changes. */
export default function RetailerVisitEntriesPage() {
  const [statusFilter, setStatusFilter] = useState<VisitStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [territoryId, setTerritoryId] = useState("");
  const [retailerId, setRetailerId] = useState("");
  const [beatId, setBeatId] = useState("");
  const [mrUserId, setMrUserId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const territories = useTerritories();
  const retailers = useRetailers();
  const employees = useEmployees();
  const beatNames = useQuery({ queryKey: ["beats-lookup"], queryFn: () => api<PageType<MasterRecord>>(pageUrl("/beats", { size: 200 })) });

  const statusCountQueries = useQueries({
    queries: STATUSES.map((status) => ({
      queryKey: ["retailer-visit-entries-count", status],
      queryFn: () => fetchRetailerVisits({ status, size: 1 }).then((page) => page.total),
    })),
  });
  const statusCounts = Object.fromEntries(STATUSES.map((status, index) => [status, statusCountQueries[index].data ?? 0])) as Record<VisitStatus, number>;
  const totalCount = STATUSES.reduce((sum, status) => sum + (statusCounts[status] ?? 0), 0);

  const filters: RetailerVisitFilters = useMemo(
    () => ({
      status: statusFilter === "all" ? undefined : statusFilter,
      retailer_id: retailerId || undefined,
      territory_id: territoryId || undefined,
      beat_id: beatId || undefined,
      mr_user_id: mrUserId || undefined,
      visit_date_from: dateFrom || undefined,
      visit_date_to: dateTo || undefined,
      search: search || undefined,
      page,
      size: 20,
    }),
    [statusFilter, retailerId, territoryId, beatId, mrUserId, dateFrom, dateTo, search, page]
  );

  const visits = useQuery({ queryKey: ["retailer-visit-entries", filters], queryFn: () => fetchRetailerVisits(filters) });
  const items = visits.data?.items ?? [];
  const total = visits.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));

  function selectStatus(next: VisitStatus | "all") {
    setPage(1);
    setStatusFilter(next);
  }

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700">
            <ClipboardList size={14} /> Company-wide records
          </div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Retailer Visit Entries</h2>
          <p className="muted-copy">Browse every retailer visit captured across the company, with GPS, order and submission context.</p>
        </div>
      </div>

      <PageHelp
        purpose="The admin browsing view of every Retailer Visit entry across the company -- mirrors Survey Entries, but for the Retailer Visit workflow."
        workflow={["Use the status tabs or filters to narrow the list", "Open any entry to see its full GPS, product, competitor, doctor and order detail", "Field staff still create and manage their own visits from Retailer Visits"]}
        nextStep="Open an entry to review it, or adjust filters to find a specific visit."
      />

      <Card className="mt-5 overflow-hidden">
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
          <button
            onClick={() => selectStatus("all")}
            className={`rounded-xl px-3 py-2 text-sm font-bold ${statusFilter === "all" ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}
          >
            All ({totalCount})
          </button>
          {STATUSES.map((status) => (
            <button
              key={status}
              onClick={() => selectStatus(status)}
              className={`rounded-xl px-3 py-2 text-sm font-bold ${statusFilter === status ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}
            >
              {STATUS_LABELS[status]} ({statusCounts[status] ?? 0})
            </button>
          ))}
        </div>

        <div className="grid gap-4 border-b border-slate-100 p-5 md:grid-cols-2 xl:grid-cols-4">
          <label className="relative normal-case tracking-normal" htmlFor="entries-search">
            <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
            <input
              id="entries-search"
              className="pl-9"
              placeholder="Search visit reference or retailer"
              value={search}
              onChange={(event) => {
                setPage(1);
                setSearch(event.target.value);
              }}
            />
          </label>
          <select aria-label="Filter by territory" value={territoryId} onChange={(event) => { setPage(1); setTerritoryId(event.target.value); }}>
            <option value="">All territories</option>
            {territories.data?.map((territory) => <option key={territory.id} value={territory.id}>{territory.name}</option>)}
          </select>
          <select aria-label="Filter by retailer" value={retailerId} onChange={(event) => { setPage(1); setRetailerId(event.target.value); }}>
            <option value="">All retailers</option>
            {retailers.data?.map((retailer) => <option key={retailer.id} value={retailer.id}>{retailer.name}</option>)}
          </select>
          <select aria-label="Filter by beat" value={beatId} onChange={(event) => { setPage(1); setBeatId(event.target.value); }}>
            <option value="">All beats</option>
            {beatNames.data?.items.map((beat) => <option key={beat.id} value={beat.id}>{beat.name}</option>)}
          </select>
          <select aria-label="Filter by MR" value={mrUserId} onChange={(event) => { setPage(1); setMrUserId(event.target.value); }}>
            <option value="">All MRs</option>
            {employees.data?.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
          </select>
          <label className="block text-sm" htmlFor="entries-date-from">
            <span className="text-xs text-slate-500">From</span>
            <input id="entries-date-from" type="date" value={dateFrom} onChange={(event) => { setPage(1); setDateFrom(event.target.value); }} />
          </label>
          <label className="block text-sm" htmlFor="entries-date-to">
            <span className="text-xs text-slate-500">To</span>
            <input id="entries-date-to" type="date" value={dateTo} onChange={(event) => { setPage(1); setDateTo(event.target.value); }} />
          </label>
        </div>

        {visits.isLoading && (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, index) => <div key={index} className="skeleton h-16 w-full rounded-xl" />)}
          </div>
        )}

        {visits.isError && <div className="p-8 text-center text-sm text-rose-600">{describeError(visits.error)}</div>}

        {!visits.isLoading && !visits.isError && !items.length && <div className="p-12 text-center text-slate-500">No retailer visit entries match the selected filters.</div>}

        {!visits.isLoading && !visits.isError && items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                  <tr>
                    <th className="p-4">Reference</th>
                    <th className="p-4">Date</th>
                    <th className="p-4">Retailer</th>
                    <th className="p-4">Territory</th>
                    <th className="p-4">Beat</th>
                    <th className="p-4">MR</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Updated</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((visit) => (
                    <tr key={visit.id} className="border-t border-slate-100 hover:bg-brand-50/40">
                      <td className="p-4 font-black text-brand-900">{visit.visit_reference}</td>
                      <td className="p-4 text-slate-600">{formatDate(visit.visit_date)}</td>
                      <td className="p-4 text-slate-600">{visit.retailer_name ?? "-"}</td>
                      <td className="p-4 text-slate-600">{visit.territory_name ?? "-"}</td>
                      <td className="p-4 text-slate-600">{visit.beat_name ?? "-"}</td>
                      <td className="p-4 text-slate-600">{visit.mr_name ?? "-"}</td>
                      <td className="p-4"><StatusBadge status={visit.status} /></td>
                      <td className="p-4 text-slate-600">{formatDateTime(visit.updated_at)}</td>
                      <td className="p-4 text-right">
                        <Link href={`/retailer-visits/${visit.id}`}>
                          <Button variant="secondary">View</Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 p-4 text-sm text-slate-500">
              <span>Page {page} of {totalPages} &middot; {total} entries</span>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button>
                <Button variant="secondary" disabled={page >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>Next</Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </AppShell>
  );
}
