"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Pencil, Plus, Stethoscope, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { CustomTemplateFields } from "@/components/visits/CustomTemplateFields";
import { VisitModeTabs } from "@/components/visits/VisitModeTabs";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { me } from "@/lib/auth";
import { captureLocation } from "@/lib/geo";
import { submitWithOfflineSupport } from "@/lib/offlineSync";
import type { Page as PageType, Product } from "@/types/master";

type Territory = { id: string; name: string; area?: string | null };
type Beat = { id: string; name: string; territory_id: string };
type Doctor = { id: string; name: string; speciality?: string | null; territory_id?: string | null; beat_id?: string | null };

type DoctorVisitRow = {
  id: string;
  visit_reference: string;
  doctor_id: string;
  doctor_name?: string | null;
  territory_name?: string | null;
  beat_name?: string | null;
  mr_name?: string | null;
  visit_date: string;
  status: string;
  pob_amount: number;
  next_follow_up_date?: string | null;
  products_detailed?: { name?: string }[];
  samples_given?: { name?: string; qty?: number }[];
  remarks?: string | null;
  hierarchy_snapshot?: { zone_name?: string | null; region_name?: string | null; territory_name?: string | null } | null;
};

export default function DoctorVisitsPage() {
  const qc = useQueryClient();
  const auth = useQuery({ queryKey: ["me"], queryFn: me });
  const [territoryId, setTerritoryId] = useState("");
  const [beatId, setBeatId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [visitDate, setVisitDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedProduct, setSelectedProduct] = useState("");
  const [sampleName, setSampleName] = useState("");
  const [sampleQty, setSampleQty] = useState("1");
  const [pobAmount, setPobAmount] = useState("0");
  const [nextFollowUp, setNextFollowUp] = useState("");
  const [remarks, setRemarks] = useState("");
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});

  function startEdit(v: DoctorVisitRow) {
    setEditingId(v.id);
    setDoctorId(v.doctor_id);
    setVisitDate(v.visit_date);
    setSelectedProduct(v.products_detailed?.[0]?.name ?? "");
    setSampleName(v.samples_given?.[0]?.name ?? "");
    setSampleQty(String(v.samples_given?.[0]?.qty ?? 1));
    setPobAmount(String(v.pob_amount ?? 0));
    setNextFollowUp(v.next_follow_up_date ?? "");
    setRemarks(v.remarks ?? "");
  }

  function cancelEdit() {
    setEditingId(null);
    setSampleName("");
    setSampleQty("1");
    setPobAmount("0");
    setNextFollowUp("");
    setRemarks("");
    setCustomValues({});
  }

  const territories = useQuery({ queryKey: ["territories", "dv"], queryFn: () => api<PageType<Territory>>("/territories?page=1&size=200") });
  const beats = useQuery({ queryKey: ["beats", "dv"], queryFn: () => api<PageType<Beat>>("/beats?page=1&size=300") });
  const doctors = useQuery({ queryKey: ["doctors", "all-dv"], queryFn: () => api<PageType<Doctor>>("/doctors?page=1&size=300") });
  const products = useQuery({ queryKey: ["products", "all-dv"], queryFn: () => api<PageType<Product>>("/products?page=1&size=200") });
  const visits = useQuery({ queryKey: ["doctor-visits"], queryFn: () => api<DoctorVisitRow[]>("/doctor-visits") });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const dId = new URLSearchParams(window.location.search).get("doctor_id");
    if (!dId) return;
    setDoctorId(dId);
    const found = (doctors.data?.items ?? []).find((d) => d.id === dId);
    if (found?.territory_id) setTerritoryId(found.territory_id);
    if (found?.beat_id) setBeatId(found.beat_id);
  }, [doctors.data?.items]);

  useEffect(() => {
    const userTid = (auth.data as { territory_id?: string | null } | undefined)?.territory_id;
    if (userTid && !territoryId) setTerritoryId(userTid);
  }, [auth.data, territoryId]);

  const filteredBeats = useMemo(() => {
    const all = beats.data?.items ?? [];
    return territoryId ? all.filter((b) => b.territory_id === territoryId) : all;
  }, [beats.data?.items, territoryId]);

  const filteredDoctors = useMemo(() => {
    const all = doctors.data?.items ?? [];
    if (beatId) {
      const byBeat = all.filter((d) => d.beat_id === beatId);
      return byBeat;
    }
    if (territoryId) {
      return all.filter((d) => !d.territory_id || d.territory_id === territoryId);
    }
    return all;
  }, [doctors.data?.items, territoryId, beatId]);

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
    if (!doctorId) {
      toast({ title: "Select a doctor", tone: "error" });
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        doctor_id: doctorId,
        territory_id: territoryId || null,
        beat_id: beatId || null,
        visit_date: visitDate,
        status: "submitted",
        check_in_latitude: gps?.lat ?? null,
        check_in_longitude: gps?.lng ?? null,
        products_detailed: selectedProduct ? [{ name: selectedProduct }] : [],
        samples_given: sampleName ? [{ name: sampleName, qty: Number(sampleQty) || 1 }] : [],
        pob_amount: Number(pobAmount || 0),
        next_follow_up_date: nextFollowUp || null,
        remarks: remarks || null,
        custom_values: customValues,
      };
      if (editingId) {
        await api(`/doctor-visits/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        toast({ title: "Doctor visit updated", tone: "success" });
        await qc.invalidateQueries({ queryKey: ["doctor-visits"] });
        cancelEdit();
        return;
      }
      const res = await submitWithOfflineSupport("/doctor-visits", payload, `Doctor Visit (${visitDate})`);
      if (res.synced) {
        toast({ title: "Doctor visit submitted", tone: "success" });
        await qc.invalidateQueries({ queryKey: ["doctor-visits"] });
      } else {
        toast({ title: "Saved offline — will auto-sync when internet returns", tone: "success" });
      }
      setSampleName("");
      setPobAmount("0");
      setRemarks("");
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Failed to save doctor visit", tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    await api(`/doctor-visits/${id}`, { method: "DELETE" });
    toast({ title: "Doctor visit deleted", tone: "success" });
    await qc.invalidateQueries({ queryKey: ["doctor-visits"] });
  }

  return (
    <AppShell>
      <VisitModeTabs active="doctor" />
      <PageHeader
        title="Doctor Visits (HQ → Patch → Doctors)"
        description="Select Headquarter (HQ) and Patch (Beat) to filter doctors for that patch, record detailing/samples/POB, and sync offline."
        actions={
          <Button variant="secondary" onClick={() => void grabGps()}>
            <MapPin size={15} /> {gps ? `GPS: ${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}` : "Capture GPS"}
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[410px_1fr]">
        <Card className="p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
            <Stethoscope size={17} className="text-brand-600" /> New Doctor Visit
          </h2>
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Headquarter (HQ)</label>
                <select
                  value={territoryId}
                  onChange={(e) => {
                    setTerritoryId(e.target.value);
                    setBeatId("");
                    setDoctorId("");
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
                >
                  <option value="">All HQs</option>
                  {(territories.data?.items ?? []).map((t) => (
                    <option key={t.id} value={t.id}>{t.area || t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Patch (Beat)</label>
                <select
                  value={beatId}
                  onChange={(e) => {
                    setBeatId(e.target.value);
                    setDoctorId("");
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
                >
                  <option value="">All Patches ({filteredBeats.length})</option>
                  {filteredBeats.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-600">Doctor *</label>
                <span className="text-[11px] font-semibold text-brand-700">{filteredDoctors.length} doctor(s)</span>
              </div>
              <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <option value="">Select doctor...</option>
                {filteredDoctors.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} {d.speciality ? `(${d.speciality})` : ""}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Visit Date</label>
                <input type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">POB Amount (Rs.)</label>
                <input type="number" min="0" step="0.01" value={pobAmount} onChange={(e) => setPobAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Product Detailed</label>
              <select value={selectedProduct} onChange={(e) => setSelectedProduct(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <option value="">Select product...</option>
                {(products.data?.items ?? []).map((p) => (
                  <option key={p.id} value={p.name}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-[1fr_90px] gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Sample / Gift Given</label>
                <input value={sampleName} onChange={(e) => setSampleName(e.target.value)} placeholder="e.g. Absoliv 10s" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Qty</label>
                <input type="number" min="1" value={sampleQty} onChange={(e) => setSampleQty(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Next Follow-Up Date</label>
              <input type="date" value={nextFollowUp} onChange={(e) => setNextFollowUp(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Call Remarks</label>
              <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Doctor feedback & commitment..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <CustomTemplateFields visitType="doctor" value={customValues} onChange={setCustomValues} />
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={submitting}>
                <Plus size={15} /> {submitting ? "Saving..." : editingId ? "Update Doctor Visit" : "Submit Doctor Visit"}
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
          <h2 className="mb-4 text-base font-bold text-slate-900">Recent Doctor Visits ({visits.data?.length ?? 0})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Date / Ref</th>
                  <th className="py-2 pr-3">Doctor</th>
                  <th className="py-2 pr-3">HQ / Patch</th>
                  <th className="py-2 pr-3">Detailed / POB</th>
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
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{v.doctor_name ?? "-"}</td>
                    <td className="py-2.5 pr-3 text-xs text-slate-600">
                      <div>{v.territory_name || v.hierarchy_snapshot?.territory_name || "-"}</div>
                      <div className="text-slate-400">{v.beat_name || "-"}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-700">
                      <div>{(v.products_detailed ?? []).map((p) => p.name).join(", ") || "-"}</div>
                      <div className="font-semibold text-emerald-700">POB: Rs. {Number(v.pob_amount || 0).toFixed(2)}</div>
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
                  <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-500">No doctor visits logged yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
