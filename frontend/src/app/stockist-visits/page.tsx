"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { CustomTemplateFields } from "@/components/visits/CustomTemplateFields";
import { VisitModeTabs } from "@/components/visits/VisitModeTabs";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { captureLocation } from "@/lib/geo";
import { submitWithOfflineSupport } from "@/lib/offlineSync";
import type { Page as PageType } from "@/types/master";

type Retailer = { id: string; name: string };

type StockistVisitRow = {
  id: string;
  visit_reference: string;
  stockist_id: string;
  stockist_name?: string | null;
  mr_name?: string | null;
  visit_date: string;
  status: string;
  primary_order_amount: number;
  payment_collected: number;
  outstanding_amount: number;
  remarks?: string | null;
  hierarchy_snapshot?: { zone_name?: string | null; region_name?: string | null } | null;
};

export default function StockistVisitsPage() {
  const qc = useQueryClient();
  const [stockistId, setStockistId] = useState("");
  const [visitDate, setVisitDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [primaryOrder, setPrimaryOrder] = useState("0");
  const [paymentCollected, setPaymentCollected] = useState("0");
  const [outstanding, setOutstanding] = useState("0");
  const [remarks, setRemarks] = useState("");
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});

  function startEdit(v: StockistVisitRow) {
    setEditingId(v.id);
    setStockistId(v.stockist_id);
    setVisitDate(v.visit_date);
    setPrimaryOrder(String(v.primary_order_amount ?? 0));
    setPaymentCollected(String(v.payment_collected ?? 0));
    setOutstanding(String(v.outstanding_amount ?? 0));
    setRemarks(v.remarks ?? "");
  }

  function cancelEdit() {
    setEditingId(null);
    setPrimaryOrder("0");
    setPaymentCollected("0");
    setOutstanding("0");
    setRemarks("");
    setCustomValues({});
  }

  const stockists = useQuery({ queryKey: ["retailers", "stockist-visits"], queryFn: () => api<PageType<Retailer>>("/retailers/stockists?page=1&size=200") });
  const visits = useQuery({ queryKey: ["stockist-visits"], queryFn: () => api<StockistVisitRow[]>("/stockist-visits") });

  async function grabGps() {
    const pos = await captureLocation();
    if (pos) {
      setGps({ lat: pos.latitude, lng: pos.longitude });
      toast({ title: "GPS captured", tone: "success" });
    } else {
      toast({ title: "Unable to capture GPS", tone: "error" });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!stockistId) {
      toast({ title: "Select a stockist", tone: "error" });
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        stockist_id: stockistId,
        visit_date: visitDate,
        status: "submitted",
        check_in_latitude: gps?.lat ?? null,
        check_in_longitude: gps?.lng ?? null,
        pob_amount: Number(primaryOrder || 0),
        primary_order_amount: Number(primaryOrder || 0),
        payment_collected: Number(paymentCollected || 0),
        outstanding_amount: Number(outstanding || 0),
        remarks: remarks || null,
        custom_values: customValues,
      };
      if (editingId) {
        await api(`/stockist-visits/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        toast({ title: "Stockist visit updated", tone: "success" });
        await qc.invalidateQueries({ queryKey: ["stockist-visits"] });
        cancelEdit();
        return;
      }
      const res = await submitWithOfflineSupport(
        "/stockist-visits",
        payload,
        `Stockist Visit (${visitDate})`,
      );
      if (res.synced) {
        toast({ title: "Stockist visit submitted", tone: "success" });
        await qc.invalidateQueries({ queryKey: ["stockist-visits"] });
      } else {
        toast({ title: "Saved offline — will auto-sync when online", tone: "success" });
      }
      setPrimaryOrder("0");
      setPaymentCollected("0");
      setOutstanding("0");
      setRemarks("");
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Failed to save stockist visit", tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    await api(`/stockist-visits/${id}`, { method: "DELETE" });
    toast({ title: "Stockist visit deleted", tone: "success" });
    await qc.invalidateQueries({ queryKey: ["stockist-visits"] });
  }

  return (
    <AppShell>
      <VisitModeTabs active="stockist" />
      <PageHeader
        title="Stockist Visit (Daily Report)"
        description="Select your Stockist, enter Personal Order Booking (POB) amount if any, and submit. Month-end Stock & Sales Statement is separate under SSS."
        actions={
          <Button variant="secondary" onClick={() => void grabGps()}>
            <MapPin size={15} /> {gps ? `GPS: ${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}` : "Capture GPS"}
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <Card className="p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
            <Briefcase size={17} className="text-brand-600" /> Report Stockist Visit
          </h2>
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="text-xs font-semibold text-slate-600">Select Stockist *</label>
              <select value={stockistId} onChange={(e) => setStockistId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <option value="">Select stockist...</option>
                {(stockists.data?.items ?? []).map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Visit Date</label>
              <input type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">POB Amount (Personal Order Booking, Rs.)</label>
              <input type="number" min="0" step="0.01" value={primaryOrder} onChange={(e) => setPrimaryOrder(e.target.value)} placeholder="Enter POB amount if any (0 if none)" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-slate-600">Payment Recd (Optional)</label>
                <input type="number" min="0" step="0.01" value={paymentCollected} onChange={(e) => setPaymentCollected(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Outstanding (Optional)</label>
                <input type="number" min="0" step="0.01" value={outstanding} onChange={(e) => setOutstanding(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Stock & Dispatch Remarks</label>
              <textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Stock shortages, expiry return notes, dispatch details..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <CustomTemplateFields visitType="stockist" value={customValues} onChange={setCustomValues} />
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={submitting}>
                <Plus size={15} /> {submitting ? "Saving..." : editingId ? "Update Stockist Visit" : "Submit Stockist Visit"}
              </Button>
              {editingId && (
                <Button type="button" variant="secondary" onClick={cancelEdit}>
                  Cancel
                </Button>
              )}
            </div>
          </form>
        </Card>

        <Card className="overflow-hidden p-5">
          <h2 className="mb-4 text-base font-bold text-slate-900">Stockist Visit History ({visits.data?.length ?? 0})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Date / Ref</th>
                  <th className="py-2 pr-3">Stockist</th>
                  <th className="py-2 pr-3">Primary Order</th>
                  <th className="py-2 pr-3">Payment / Due</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(visits.data ?? []).map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900">{v.visit_date}</div>
                      <div className="text-xs text-slate-500">{v.visit_reference}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{v.stockist_name ?? "-"}</td>
                    <td className="py-2.5 pr-3 font-semibold text-brand-700">Rs. {Number(v.primary_order_amount || 0).toFixed(2)}</td>
                    <td className="py-2.5 pr-3 text-xs">
                      <div className="text-emerald-700">Recd: Rs. {Number(v.payment_collected || 0).toFixed(2)}</div>
                      <div className="text-amber-700">Due: Rs. {Number(v.outstanding_amount || 0).toFixed(2)}</div>
                    </td>
                    <td className="py-2.5 pr-3"><Badge tone="green">{v.status}</Badge></td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => startEdit(v)} title="Edit" className="rounded p-1 text-blue-600 hover:bg-blue-50">
                          <Pencil size={15} />
                        </button>
                        <button type="button" onClick={() => void handleDelete(v.id)} title="Delete" className="rounded p-1 text-rose-600 hover:bg-rose-50">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {(visits.data ?? []).length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-500">No stockist visits recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
