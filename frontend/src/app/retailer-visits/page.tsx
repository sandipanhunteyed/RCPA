"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, MapPin, Pencil, Plus, Search, Trash2, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { VisitModeTabs } from "@/components/visits/VisitModeTabs";
import { CancelVisitDialog } from "@/components/retailer-visits/CancelVisitDialog";
import { StatusBadge } from "@/components/retailer-visits/StatusBadge";
import { VisitsDashboardSummary } from "@/components/retailer-visits/VisitsDashboardSummary";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHelp } from "@/components/shared/PageHelp";
import { api, ApiError, pageUrl } from "@/lib/api";
import { cancelVisit, deleteRetailerVisit, fetchRetailerVisits, reopenRetailerVisit } from "@/lib/retailerVisitApi";
import { useEmployees, useRetailers, useTerritories } from "@/lib/visitMasterOptions";
import { useAuthStore } from "@/stores/authStore";
import type { MasterRecord, Page as PageType } from "@/types/master";
import type { RetailerVisitFilters, RetailerVisitListItem, VisitStatus } from "@/types/retailerVisit";

const STATUS_OPTIONS: { value: VisitStatus | ""; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "checked_in", label: "Checked In" },
  { value: "in_progress", label: "In Progress" },
  { value: "submitted", label: "Submitted" },
  { value: "cancelled", label: "Cancelled" },
];

const ADMIN_ROLES = new Set(["admin", "super_admin", "manager"]);

function formatDate(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-GB");
}

function formatDateTime(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-GB");
}

function formatDistance(value: string | number | null) {
  if (value === null || value === undefined) return "-";
  return `${Number(value).toFixed(0)} m`;
}

// Surfaces a safe, actionable reason instead of a bare "something went wrong" -- the raw
// error (which may include a stack trace) is logged to the console for developers, never rendered.
function describeVisitsError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session has expired. Please sign in again.";
    if (error.status === 403) return "You do not have permission to view retailer visits.";
    if (error.status === 404) return "The Retailer Visit service is unavailable. Please contact support.";
    if (error.status === 422) return "One of the selected filters is invalid. Please adjust them and try again.";
    if (error.status >= 500) return "The server could not complete the request. Please try again.";
  }
  if (error instanceof TypeError && /fetch/i.test(error.message)) {
    return "Could not reach the backend service. Please confirm the API is running.";
  }
  return "Could not load retailer visits. Please refresh and try again.";
}

export default function RetailerVisitsPage() {
  const qc = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const canFilterByMr = Boolean(user && ADMIN_ROLES.has(user.role));

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<VisitStatus | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [retailerId, setRetailerId] = useState("");
  const [territoryId, setTerritoryId] = useState("");
  const [beatId, setBeatId] = useState("");
  const [mrUserId, setMrUserId] = useState("");
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<RetailerVisitListItem>();

  const territories = useTerritories();
  const retailers = useRetailers();
  const employees = useEmployees();

  const filters: RetailerVisitFilters = useMemo(
    () => ({
      status: status || undefined,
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
    [status, retailerId, territoryId, beatId, mrUserId, dateFrom, dateTo, search, page]
  );

  const visits = useQuery({ queryKey: ["retailer-visits", filters], queryFn: () => fetchRetailerVisits(filters) });

  useEffect(() => {
    if (visits.error) console.error("Retailer visits list failed to load:", visits.error);
  }, [visits.error]);
  // Beats aren't part of the filter bar's master list yet in this phase, but are shown per row via a lightweight lookup.
  const beatNames = useQuery({ queryKey: ["beats-lookup"], queryFn: () => api<PageType<MasterRecord>>(pageUrl("/beats", { size: 200 })) });

  const router = useRouter();
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => cancelVisit(id, reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["retailer-visits"] });
      toast({ title: "Visit cancelled", tone: "success" });
      setCancelTarget(undefined);
    },
    onError: (error) => toast({ title: "Could not cancel visit", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const reopenMutation = useMutation({
    mutationFn: (id: string) => reopenRetailerVisit(id),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: ["retailer-visits"] });
      toast({ title: "Visit reopened for editing", tone: "success" });
      router.push(`/retailer-visits/${id}`);
    },
    onError: (error) => toast({ title: "Could not reopen visit", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteRetailerVisit(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["retailer-visits"] });
      toast({ title: "Visit deleted", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not delete visit", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const items = visits.data?.items ?? [];
  const total = visits.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));

  // Names come straight from the API now (denormalized server-side), so a row always
  // resolves correctly regardless of how many retailers/territories/beats/users the
  // company has -- no more bulk-fetching a capped list of masters just to label a row.

  const canCancelRow = (visit: RetailerVisitListItem) => (visit.status === "draft" || visit.status === "checked_in" || visit.status === "in_progress") && (user?.id === visit.mr_user_id || canFilterByMr);

  const latestDraft = useQuery({
    queryKey: ["retailer-visits", "latest-draft"],
    queryFn: () => fetchRetailerVisits({ status: "draft", size: 1 }),
  });
  const draftToContinue = latestDraft.data?.items[0];

  return (
    <AppShell>
      <VisitModeTabs active="retailer" />
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700">
            <MapPin size={14} /> Field workflow
          </div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Retailer Visits</h2>
          <p className="muted-copy">Plan, capture, and submit retailer visits with GPS check-in/out, product and doctor observations.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {draftToContinue && (
            <Link href={`/retailer-visits/${draftToContinue.id}`}>
              <Button variant="secondary">
                <ArrowRight size={16} /> Continue Draft ({draftToContinue.visit_reference})
              </Button>
            </Link>
          )}
          <Link href="/retailer-visits/new">
            <Button>
              <Plus size={16} /> Create Visit
            </Button>
          </Link>
        </div>
      </div>

      <PageHelp
        purpose="Your starting point for the Retailer Visit workflow -- plan, track, and submit field visits with GPS check-in/out and product/competitor/doctor/prescription observations."
        workflow={["Review today's activity and any configuration warnings below", "Create Visit to start a new visit, or Continue Draft to resume one", "Open any visit to work through GPS check-in, observations, outcome, and submission"]}
        nextStep={draftToContinue ? `Continue your draft visit ${draftToContinue.visit_reference}, or create a new one.` : "Create Visit to start your next Retailer Visit."}
      />

      <div className="my-5">
        <VisitsDashboardSummary user={user} />
      </div>

      <Card className="overflow-hidden">
        <div className="grid gap-4 border-b border-slate-100 p-5 md:grid-cols-2 xl:grid-cols-4">
          <label className="relative normal-case tracking-normal" htmlFor="visit-search">
            <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
            <input
              id="visit-search"
              className="pl-9"
              placeholder="Search visit reference or retailer"
              value={search}
              onChange={(event) => {
                setPage(1);
                setSearch(event.target.value);
              }}
            />
          </label>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(event) => {
              setPage(1);
              setStatus(event.target.value as VisitStatus | "");
            }}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by territory"
            value={territoryId}
            onChange={(event) => {
              setPage(1);
              setTerritoryId(event.target.value);
            }}
          >
            <option value="">All territories</option>
            {territories.data?.map((territory) => (
              <option key={territory.id} value={territory.id}>
                {territory.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by retailer"
            value={retailerId}
            onChange={(event) => {
              setPage(1);
              setRetailerId(event.target.value);
            }}
          >
            <option value="">All retailers</option>
            {retailers.data?.map((retailer) => (
              <option key={retailer.id} value={retailer.id}>
                {retailer.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by beat"
            value={beatId}
            onChange={(event) => {
              setPage(1);
              setBeatId(event.target.value);
            }}
          >
            <option value="">All beats</option>
            {beatNames.data?.items.map((beat) => (
              <option key={beat.id} value={beat.id}>
                {beat.name}
              </option>
            ))}
          </select>
          <label className="block text-sm" htmlFor="date-from">
            <span className="text-xs text-slate-500">From</span>
            <input
              id="date-from"
              type="date"
              value={dateFrom}
              onChange={(event) => {
                setPage(1);
                setDateFrom(event.target.value);
              }}
            />
          </label>
          <label className="block text-sm" htmlFor="date-to">
            <span className="text-xs text-slate-500">To</span>
            <input
              id="date-to"
              type="date"
              value={dateTo}
              onChange={(event) => {
                setPage(1);
                setDateTo(event.target.value);
              }}
            />
          </label>
          {canFilterByMr && (
            <select
              aria-label="Filter by MR"
              value={mrUserId}
              onChange={(event) => {
                setPage(1);
                setMrUserId(event.target.value);
              }}
            >
              <option value="">All MRs</option>
              {employees.data?.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {visits.isLoading && (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="skeleton h-16 w-full rounded-xl" />
            ))}
          </div>
        )}

        {visits.isError && <div className="p-8 text-center text-sm text-rose-600">{describeVisitsError(visits.error)}</div>}

        {!visits.isLoading && !visits.isError && !items.length && <div className="p-12 text-center text-slate-500">No retailer visits match the current filters.</div>}

        {!visits.isLoading && !visits.isError && items.length > 0 && (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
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
                    <th className="p-4">Check-in</th>
                    <th className="p-4">Distance</th>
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
                      <td className="p-4">
                        <StatusBadge status={visit.status} />
                      </td>
                      <td className="p-4 text-slate-600">{visit.started_at ? formatDateTime(visit.started_at) : "-"}</td>
                      <td className="p-4 text-slate-600">{formatDistance(visit.retailer_distance_meters)}</td>
                      <td className="p-4 text-slate-600">{formatDateTime(visit.updated_at)}</td>
                      <td className="p-4">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Link href={`/retailer-visits/${visit.id}`}>
                            <Button size="sm" variant="secondary">{visit.status === "draft" ? "Continue Draft" : visit.status === "submitted" ? "View" : "Open"}</Button>
                          </Link>
                          {visit.status === "submitted" && canFilterByMr && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={reopenMutation.isPending}
                              onClick={() => {
                                if (window.confirm(`Reopen ${visit.visit_reference} for editing?`)) {
                                  reopenMutation.mutate(visit.id);
                                }
                              }}
                            >
                              <Pencil size={14} /> Edit
                            </Button>
                          )}
                          {canCancelRow(visit) && (
                            <Button size="sm" variant="ghost" className="text-amber-700 hover:bg-amber-50" onClick={() => setCancelTarget(visit)}>
                              <XCircle size={14} /> Cancel
                            </Button>
                          )}
                          {(isAdmin || (visit.status !== "submitted" && user?.id === visit.mr_user_id)) && (
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={deleteMutation.isPending}
                              onClick={() => {
                                if (window.confirm(`Delete visit ${visit.visit_reference}? This cannot be undone.`)) {
                                  deleteMutation.mutate(visit.id);
                                }
                              }}
                            >
                              <Trash2 size={14} /> Delete
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="space-y-2 p-3 md:hidden">
              {items.map((visit) => (
                <Card key={visit.id} className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-black text-brand-900">{visit.visit_reference}</p>
                      <p className="text-xs text-slate-500">{formatDate(visit.visit_date)}</p>
                    </div>
                    <StatusBadge status={visit.status} />
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-600">
                    <div><dt className="text-slate-400">Retailer</dt><dd className="font-semibold">{visit.retailer_name ?? "-"}</dd></div>
                    <div><dt className="text-slate-400">Territory</dt><dd>{visit.territory_name ?? "-"}</dd></div>
                    <div><dt className="text-slate-400">MR</dt><dd>{visit.mr_name ?? "-"}</dd></div>
                    <div><dt className="text-slate-400">Distance</dt><dd>{formatDistance(visit.retailer_distance_meters)}</dd></div>
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/retailer-visits/${visit.id}`} className="flex-1">
                      <Button size="sm" variant="secondary" className="w-full">
                        {visit.status === "draft" ? "Continue Draft" : visit.status === "submitted" ? "View" : "Open"}
                      </Button>
                    </Link>
                    {visit.status === "submitted" && canFilterByMr && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          if (window.confirm(`Reopen ${visit.visit_reference} for editing?`)) reopenMutation.mutate(visit.id);
                        }}
                      >
                        <Pencil size={14} /> Edit
                      </Button>
                    )}
                    {canCancelRow(visit) && (
                      <Button size="sm" variant="ghost" className="text-amber-700 hover:bg-amber-50" onClick={() => setCancelTarget(visit)}>
                        <XCircle size={14} />
                      </Button>
                    )}
                    {(isAdmin || (visit.status !== "submitted" && user?.id === visit.mr_user_id)) && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          if (window.confirm(`Delete visit ${visit.visit_reference}?`)) deleteMutation.mutate(visit.id);
                        }}
                      >
                        <Trash2 size={14} />
                      </Button>
                    )}
                  </div>
                </Card>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 p-4 text-sm text-slate-500">
              <span>
                Page {page} of {totalPages} · {total} visits
              </span>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                  Previous
                </Button>
                <Button variant="secondary" disabled={page >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <CancelVisitDialog
        open={Boolean(cancelTarget)}
        submitting={cancelMutation.isPending}
        onCancel={() => setCancelTarget(undefined)}
        onConfirm={(reason) => cancelTarget && cancelMutation.mutate({ id: cancelTarget.id, reason })}
      />
    </AppShell>
  );
}
