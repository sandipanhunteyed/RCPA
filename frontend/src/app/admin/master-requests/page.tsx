"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { listAdminMasterRequests } from "@/lib/masterRequestsApi";
import { hasPermission } from "@/lib/permissions";
import { me } from "@/lib/auth";
import { useAuthStore } from "@/stores/authStore";
import { duplicateCount, formatShortDate, MasterRequestStatusBadge, masterTypeLabel, requestNumber } from "@/components/master-requests/ui";
import type { MasterRequestStatus, MasterRequestType } from "@/types/masterRequest";

const statusOptions: Array<{ value: MasterRequestStatus | ""; label: string }> = [
  { value: "", label: "All statuses" },
  { value: "submitted", label: "Pending" },
  { value: "under_review", label: "Under Review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "merged", label: "Merged" },
  { value: "returned", label: "Returned" },
  { value: "cancelled", label: "Cancelled" },
  { value: "draft", label: "Draft" },
];

const typeOptions: Array<{ value: MasterRequestType | ""; label: string }> = [
  { value: "", label: "All types" },
  { value: "doctor", label: "Doctor" },
  { value: "retailer", label: "Retailer" },
  { value: "hospital", label: "Hospital / Clinic" },
  { value: "competitor", label: "Competitor" },
  { value: "territory", label: "Territory" },
];

export default function MasterRequestsPage() {
  const authUser = useAuthStore((state) => state.user);
  const currentUser = useQuery({ queryKey: ["me"], queryFn: me, enabled: !authUser, staleTime: 60_000 });
  const effectiveUser = authUser ?? currentUser.data;
  const canView = hasPermission(effectiveUser, "master_requests.review") || hasPermission(effectiveUser, "master_requests.view_team");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<MasterRequestStatus | "">("submitted");
  const [masterType, setMasterType] = useState<MasterRequestType | "">("");
  const [page, setPage] = useState(1);

  const requests = useQuery({
    queryKey: ["admin-master-requests", page, search, status, masterType],
    queryFn: () => listAdminMasterRequests({ page, size: 20, search, status, master_type: masterType }),
    enabled: canView,
  });

  const items = requests.data?.items ?? [];
  const pages = useMemo(() => {
    if (!requests.data) return 1;
    return Math.max(1, Math.ceil(requests.data.total / requests.data.size));
  }, [requests.data]);

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Configuration</p>
            <h2 className="text-2xl font-black tracking-tight text-brand-900">Master Requests</h2>
            <p className="text-sm text-slate-500">Review field-created master requests and resolve them into official records without blocking survey submission.</p>
          </div>
        </div>

        {!canView ? (
          <Card className="rounded-2xl border-slate-200 p-6 shadow-sm">
            <h3 className="text-lg font-black text-brand-900">Access denied</h3>
            <p className="mt-2 text-sm text-slate-500">You do not have permission to review master requests.</p>
          </Card>
        ) : (
          <>
            <Card className="rounded-2xl border-slate-200 p-4 shadow-sm">
              <div className="grid gap-3 lg:grid-cols-[1.5fr_220px_220px]">
                <label className="relative">
                  <Search size={15} className="absolute left-3 top-3 text-slate-400" />
                  <input
                    className="pl-9"
                    placeholder="Search request no, name, requester"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <select value={status} onChange={(event) => { setStatus(event.target.value as MasterRequestStatus | ""); setPage(1); }}>
                  {statusOptions.map((option) => <option key={option.label} value={option.value}>{option.label}</option>)}
                </select>
                <select value={masterType} onChange={(event) => { setMasterType(event.target.value as MasterRequestType | ""); setPage(1); }}>
                  {typeOptions.map((option) => <option key={option.label} value={option.value}>{option.label}</option>)}
                </select>
              </div>
            </Card>

            <Card className="overflow-hidden rounded-2xl border-slate-200 shadow-sm">
              {requests.isLoading ? (
                <div className="space-y-3 p-4">
                  {Array.from({ length: 6 }).map((_, index) => <div key={index} className="skeleton h-16 rounded-xl" />)}
                </div>
              ) : requests.isError ? (
                <div className="p-6">
                  <p className="text-sm font-bold text-rose-600">Could not load master requests right now.</p>
                  <Button className="mt-3" variant="secondary" onClick={() => requests.refetch()}>Retry</Button>
                </div>
              ) : !items.length ? (
                <div className="p-6">
                  <h3 className="text-lg font-black text-brand-900">No master requests found</h3>
                  <p className="mt-2 text-sm text-slate-500">Try a broader search or change the status filter.</p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="min-w-full">
                      <thead>
                        <tr className="border-b border-slate-100 text-left text-[11px] font-black uppercase tracking-wide text-slate-400">
                          <th className="px-4 py-3">Request No</th>
                          <th className="px-4 py-3">Type</th>
                          <th className="px-4 py-3">Name</th>
                          <th className="px-4 py-3">Requested By</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Created Date</th>
                          <th className="px-4 py-3">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((request) => (
                          <tr key={request.id} className="border-b border-slate-100 align-top">
                            <td className="px-4 py-4">
                              <p className="font-black text-brand-900">{requestNumber(request.id)}</p>
                              <p className="text-xs text-slate-400">{request.id.slice(0, 8)}</p>
                            </td>
                            <td className="px-4 py-4 text-sm font-bold text-slate-700">{masterTypeLabel(request.master_type)}</td>
                            <td className="px-4 py-4">
                              <p className="font-black text-brand-900">{request.requested_name}</p>
                              <p className="text-xs text-slate-500">{duplicateCount(request)} duplicate matches</p>
                            </td>
                            <td className="px-4 py-4 text-sm text-slate-600">{request.requester_name}</td>
                            <td className="px-4 py-4"><MasterRequestStatusBadge status={request.status} /></td>
                            <td className="px-4 py-4 text-sm text-slate-600">{formatShortDate(request.created_at)}</td>
                            <td className="px-4 py-4">
                              <Link href={`/admin/master-requests/${request.id}`}>
                                <Button variant="secondary">View</Button>
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex items-center justify-between gap-3 p-4">
                    <p className="text-sm text-slate-500">Showing {items.length} of {requests.data?.total ?? items.length} requests.</p>
                    <div className="flex gap-2">
                      <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</Button>
                      <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((current) => Math.min(pages, current + 1))}>Next</Button>
                    </div>
                  </div>
                </>
              )}
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
