"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";

type BrfRow = {
  id: string;
  doctor_name: string | null;
  user_name: string | null;
  brf_date: string;
  purpose: string;
  requested_amount: string | number;
  expected_business: string | number;
  actual_business: string | number;
  status: string;
  remarks: string | null;
};

type DoctorOption = { id: string; name: string };

export default function DoctorBrfPage() {
  const qc = useQueryClient();
  const [doctorId, setDoctorId] = useState("");
  const [brfDate, setBrfDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [purpose, setPurpose] = useState("");
  const [requestedAmount, setRequestedAmount] = useState("0");
  const [expectedBusiness, setExpectedBusiness] = useState("0");
  const [remarks, setRemarks] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const doctors = useQuery({
    queryKey: ["doctors-brf-select"],
    queryFn: () => api<Page<DoctorOption>>(pageUrl("/doctors", { size: 200 })),
  });
  const brfs = useQuery({
    queryKey: ["doctor-brfs"],
    queryFn: () => api<BrfRow[]>("/doctor-brfs"),
  });

  const createBrf = useMutation({
    mutationFn: () =>
      api("/doctor-brfs", {
        method: "POST",
        body: JSON.stringify({
          doctor_id: doctorId,
          brf_date: brfDate,
          purpose,
          requested_amount: Number(requestedAmount || 0),
          expected_business: Number(expectedBusiness || 0),
          remarks: remarks || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-brfs"] });
      setPurpose("");
      setRemarks("");
      toast({ title: "BRF submitted", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const reviewBrf = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" | "settled" }) =>
      api(`/doctor-brfs/${id}/review`, { method: "POST", body: JSON.stringify({ status }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-brfs"] });
      toast({ title: "BRF updated", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  return (
    <AppShell>
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold">BRF for Doctor</h1>
          <p className="text-sm text-muted-foreground">Submit and approve doctor Business Request Forms.</p>
        </div>

        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">Doctor
              <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="mt-1 w-full rounded border px-2 py-1">
                <option value="">Select Doctor...</option>
                {(doctors.data?.items ?? []).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">Date<input type="date" value={brfDate} onChange={(e) => setBrfDate(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">Purpose<input value={purpose} onChange={(e) => setPurpose(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">Requested Amount (Rs.)<input type="number" value={requestedAmount} onChange={(e) => setRequestedAmount(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">Expected Business (Rs.)<input type="number" value={expectedBusiness} onChange={(e) => setExpectedBusiness(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">Remarks<input value={remarks} onChange={(e) => setRemarks(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <div className="sm:col-span-3">
              <Button onClick={() => createBrf.mutate()} disabled={!doctorId || !purpose || createBrf.isPending}>
                Submit BRF
              </Button>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="mb-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search BRF by Doctor, MR, Purpose, or Status..."
              className="w-full max-w-sm rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Doctor</th>
                  <th className="py-2 pr-3">MR</th>
                  <th className="py-2 pr-3">Purpose</th>
                  <th className="py-2 pr-3">Requested</th>
                  <th className="py-2 pr-3">Expected Biz</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {(brfs.data ?? [])
                  .filter((b) => {
                    const q = searchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      (b.doctor_name ?? "").toLowerCase().includes(q) ||
                      (b.user_name ?? "").toLowerCase().includes(q) ||
                      (b.purpose ?? "").toLowerCase().includes(q) ||
                      (b.status ?? "").toLowerCase().includes(q)
                    );
                  })
                  .map((b) => (
                  <tr key={b.id} className="border-b">
                    <td className="py-2 pr-3">{b.brf_date}</td>
                    <td className="py-2 pr-3 font-medium">{b.doctor_name || "-"}</td>
                    <td className="py-2 pr-3">{b.user_name || "-"}</td>
                    <td className="py-2 pr-3">{b.purpose}</td>
                    <td className="py-2 pr-3">Rs. {b.requested_amount}</td>
                    <td className="py-2 pr-3">Rs. {b.expected_business}</td>
                    <td className="py-2 pr-3 capitalize">{b.status}</td>
                    <td className="py-2">
                      <div className="flex gap-1.5">
                        <Button onClick={() => reviewBrf.mutate({ id: b.id, status: "approved" })}>Approve</Button>
                        <Button variant="secondary" onClick={() => reviewBrf.mutate({ id: b.id, status: "settled" })}>Settle</Button>
                        <Button variant="secondary" onClick={() => reviewBrf.mutate({ id: b.id, status: "rejected" })}>Reject</Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {(brfs.data ?? []).length === 0 && (
                  <tr><td colSpan={8} className="py-6 text-center text-muted-foreground">No BRF records yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
