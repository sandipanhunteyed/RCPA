"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReceiptIndianRupee } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import { me } from "@/lib/auth";

type TaExpenseRow = {
  id: string;
  user_id: string;
  user_name: string | null;
  claim_date: string;
  travel_mode: string;
  from_place: string | null;
  to_place: string | null;
  distance_km: string | number;
  ta_amount: string | number;
  da_amount: string | number;
  other_amount: string | number;
  total_amount: string | number;
  remarks: string | null;
  status: "pending" | "approved" | "rejected";
  reviewed_by_name: string | null;
};

export default function TaExpensesPage() {
  return (
    <Suspense fallback={null}>
      <TaExpensesInner />
    </Suspense>
  );
}

function TaExpensesInner() {
  const qc = useQueryClient();
  const today = new Date().toLocaleDateString("en-CA");
  const monthStart = `${today.slice(0, 7)}-01`;

  const [dateFrom, setDateFrom] = useState(monthStart);
  const [dateTo, setDateTo] = useState(today);
  const [claimDate, setClaimDate] = useState(today);
  const [travelMode, setTravelMode] = useState("bike");
  const [fromPlace, setFromPlace] = useState("");
  const [toPlace, setToPlace] = useState("");
  const [distanceKm, setDistanceKm] = useState("0");
  const [taAmount, setTaAmount] = useState("0");
  const [daAmount, setDaAmount] = useState("0");
  const [otherAmount, setOtherAmount] = useState("0");
  const [remarks, setRemarks] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const searchParams = useSearchParams();
  const approvalsView = searchParams.get("tab") === "approvals";
  const authUser = useQuery({ queryKey: ["me"], queryFn: me });
  const canApprove = Boolean(authUser.data?.role && authUser.data.role !== "field_staff");

  const claimsQ = useQuery({
    queryKey: ["ta-expenses", dateFrom, dateTo, approvalsView],
    queryFn: () =>
      api<TaExpenseRow[]>(
        pageUrl("/ta-expenses", {
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          status: approvalsView ? "pending" : undefined,
        })
      ),
  });

  const submitClaim = useMutation({
    mutationFn: () =>
      api("/ta-expenses", {
        method: "POST",
        body: JSON.stringify({
          claim_date: claimDate,
          travel_mode: travelMode,
          from_place: fromPlace || null,
          to_place: toPlace || null,
          distance_km: Number(distanceKm || 0),
          ta_amount: Number(taAmount || 0),
          da_amount: Number(daAmount || 0),
          other_amount: Number(otherAmount || 0),
          remarks: remarks || null,
        }),
      }),
    onSuccess: () => {
      toast({ title: "TA / Expense claim submitted", tone: "success" });
      setFromPlace("");
      setToPlace("");
      setDistanceKm("0");
      setTaAmount("0");
      setDaAmount("0");
      setOtherAmount("0");
      setRemarks("");
      qc.invalidateQueries({ queryKey: ["ta-expenses"] });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Could not submit claim", tone: "error" }),
  });

  const reviewClaim = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "reject" }) =>
      api(`/ta-expenses/${id}/${action}`, { method: "POST" }),
    onSuccess: (_, vars) => {
      toast({ title: `Claim ${vars.action}d`, tone: "success" });
      qc.invalidateQueries({ queryKey: ["ta-expenses"] });
    },
    onError: (e) => toast({ title: "Action failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const rows = claimsQ.data ?? [];
  const totalApproved = rows.filter((r) => r.status === "approved").reduce((s, r) => s + Number(r.total_amount || 0), 0);
  const totalPending = rows.filter((r) => r.status === "pending").reduce((s, r) => s + Number(r.total_amount || 0), 0);

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">TA / DA &amp; Field Expenses</h1>
            <p className="text-sm text-slate-500">
              Submit Travel Allowance (TA), Daily Allowance (DA), and field expense claims.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label>From <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded border px-2 py-1" /></label>
            <label>To <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded border px-2 py-1" /></label>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="p-4">
            <div className="text-[11px] font-bold uppercase text-slate-500">Total Claims</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{rows.length}</div>
          </Card>
          <Card className="p-4">
            <div className="text-[11px] font-bold uppercase text-slate-500">Approved TA / DA</div>
            <div className="mt-1 text-2xl font-bold text-emerald-600">Rs. {totalApproved.toFixed(2)}</div>
          </Card>
          <Card className="p-4">
            <div className="text-[11px] font-bold uppercase text-slate-500">Pending Approval</div>
            <div className="mt-1 text-2xl font-bold text-amber-600">Rs. {totalPending.toFixed(2)}</div>
          </Card>
        </div>

        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <ReceiptIndianRupee className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">New TA / Expense Claim</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-8">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-500">Date</label>
              <input type="date" value={claimDate} onChange={(e) => setClaimDate(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-500">Mode</label>
              <select value={travelMode} onChange={(e) => setTravelMode(e.target.value)} className="mt-1 w-full rounded border bg-white px-2 py-1.5 text-xs">
                <option value="bike">Bike</option>
                <option value="car">Car</option>
                <option value="bus_train">Bus / Train</option>
                <option value="local">Local / Auto</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-500">From</label>
              <input value={fromPlace} onChange={(e) => setFromPlace(e.target.value)} placeholder="Origin" className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-500">To</label>
              <input value={toPlace} onChange={(e) => setToPlace(e.target.value)} placeholder="Destination" className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-500">Dist (km)</label>
              <input type="number" value={distanceKm} onChange={(e) => setDistanceKm(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-500">TA (Rs.)</label>
              <input type="number" value={taAmount} onChange={(e) => setTaAmount(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-500">DA (Rs.)</label>
              <input type="number" value={daAmount} onChange={(e) => setDaAmount(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-500">Other (Rs.)</label>
              <input type="number" value={otherAmount} onChange={(e) => setOtherAmount(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <input
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Field visit / travel remarks"
              className="min-w-[240px] flex-1 rounded border px-3 py-1.5 text-xs"
            />
            <Button size="sm" onClick={() => submitClaim.mutate()} disabled={submitClaim.isPending}>
              {submitClaim.isPending ? "Submitting..." : "Submit Claim"}
            </Button>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 p-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search TA claims by Employee, Route, Mode, or Status..."
              className="w-full max-w-sm rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Employee</th>
                  <th className="px-3 py-2.5">Route &amp; Mode</th>
                  <th className="px-3 py-2.5">Km</th>
                  <th className="px-3 py-2.5">TA</th>
                  <th className="px-3 py-2.5">DA</th>
                  <th className="px-3 py-2.5">Other</th>
                  <th className="px-3 py-2.5">Total (Rs.)</th>
                  <th className="px-3 py-2.5">Status</th>
                  {canApprove && <th className="px-3 py-2.5">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows
                  .filter((x) => {
                    const q = searchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      (x.user_name ?? "").toLowerCase().includes(q) ||
                      (x.from_place ?? "").toLowerCase().includes(q) ||
                      (x.to_place ?? "").toLowerCase().includes(q) ||
                      (x.travel_mode ?? "").toLowerCase().includes(q) ||
                      (x.status ?? "").toLowerCase().includes(q)
                    );
                  })
                  .map((x) => (
                  <tr key={x.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono text-slate-700">{x.claim_date}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{x.user_name || "Employee"}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase">{x.travel_mode}</span>
                      {x.from_place || "—"} → {x.to_place || "—"}
                    </td>
                    <td className="px-3 py-2.5 font-mono">{Number(x.distance_km).toFixed(1)}</td>
                    <td className="px-3 py-2.5 font-mono">Rs. {Number(x.ta_amount).toFixed(0)}</td>
                    <td className="px-3 py-2.5 font-mono">Rs. {Number(x.da_amount).toFixed(0)}</td>
                    <td className="px-3 py-2.5 font-mono">Rs. {Number(x.other_amount).toFixed(0)}</td>
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-900">Rs. {Number(x.total_amount).toFixed(2)}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                          x.status === "approved"
                            ? "bg-emerald-100 text-emerald-700"
                            : x.status === "rejected"
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {x.status}
                      </span>
                    </td>
                    {canApprove && (
                      <td className="px-3 py-2.5">
                        {x.status === "pending" ? (
                          <div className="flex gap-1.5">
                            <Button size="sm" variant="secondary" onClick={() => reviewClaim.mutate({ id: x.id, action: "approve" })}>
                              Approve
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => reviewClaim.mutate({ id: x.id, action: "reject" })}>
                              Reject
                            </Button>
                          </div>
                        ) : (
                          <span className="text-slate-400">{x.reviewed_by_name ? `By ${x.reviewed_by_name}` : "—"}</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={canApprove ? 10 : 9} className="px-4 py-8 text-center text-slate-500">
                      No TA / expense claims for {dateFrom} – {dateTo}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
