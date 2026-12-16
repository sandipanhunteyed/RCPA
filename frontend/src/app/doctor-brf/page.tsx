"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileSpreadsheet, Plus, RotateCcw, Upload, XCircle } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { api, downloadBinary, getToken } from "@/lib/api";
import { me } from "@/lib/auth";
import type { Page as PageType, Product } from "@/types/master";

type Doctor = { id: string; name: string; speciality?: string | null };

type ChemistCol = {
  chemist_index: number;
  chemist_name: string;
  place_area: string;
  contact_person: string;
  mobile_no: string;
  stockist_name: string;
  patients_served_per_month: string;
};

type BrfItemRow = {
  product_id: string | null;
  product_name: string;
  pts_snapshot: number;
  chemist_quantities: Record<string, number>;
  total_qty?: number;
  total_pts_value?: number;
};

type BrfRecord = {
  id: string;
  doctor_id: string;
  doctor_name?: string | null;
  user_name?: string | null;
  speciality?: string | null;
  doctor_phone?: string | null;
  brf_date?: string;
  brf_month?: string | null;
  period_label?: string | null;
  remarks?: string | null;
  business_potential: number;
  last_month_support: number;
  current_support: number;
  increment_amount: number;
  achievement_pct: number;
  status: string;
  approval_comments?: string | null;
  resubmission_count: number;
  chemists: ChemistCol[];
  items: BrfItemRow[];
  history: { id: string; action: string; comments?: string | null; snapshot_total_pts: number; created_at: string }[];
};

type BrfTracking = {
  month_comparison: { month: string; forms: number; potential: number; last_month: number; current_support: number; increment: number }[];
  product_analysis: { product_name: string; total_qty: number; total_pts_value: number }[];
  chemist_analysis: { chemist_name: string; total_qty: number; total_pts_value: number }[];
  total_forms: number;
};

const EMPTY_CHEMIST = (idx: number): ChemistCol => ({
  chemist_index: idx,
  chemist_name: "",
  place_area: "",
  contact_person: "",
  mobile_no: "",
  stockist_name: "",
  patients_served_per_month: "",
});

export default function DoctorBrfPage() {
  const auth = useQuery({ queryKey: ["me"], queryFn: me });
  const user = auth.data;
  const qc = useQueryClient();
  const [tab, setTab] = useState<"form" | "list" | "tracking" | "import">("form");

  const [editingBrfId, setEditingBrfId] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState("");
  const [brfMonth, setBrfMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [periodLabel, setPeriodLabel] = useState("MONTH(1-25TH)");
  const [businessPotential, setBusinessPotential] = useState("100000");
  const [lastMonthSupport, setLastMonthSupport] = useState("0");
  const [remarks, setRemarks] = useState("");
  const [chemists, setChemists] = useState<ChemistCol[]>([EMPTY_CHEMIST(1), EMPTY_CHEMIST(2), EMPTY_CHEMIST(3)]);
  const [qtys, setQtys] = useState<Record<string, Record<string, number>>>({});
  const [submitting, setSubmitting] = useState(false);

  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [importPreview, setImportPreview] = useState<{ blocks_found: number; blocks: Array<{ doctor_name: string; doctor_id: string | null; speciality: string; business_potential: number; last_month_support: number; chemists: ChemistCol[]; items: BrfItemRow[]; warnings: string[] }> } | null>(null);

  const doctors = useQuery({ queryKey: ["doctors", "brf"], queryFn: () => api<PageType<Doctor>>("/doctors?page=1&size=200") });
  const products = useQuery({ queryKey: ["products", "brf"], queryFn: () => api<PageType<Product>>("/products?page=1&size=200") });
  const brfs = useQuery({ queryKey: ["brf", "forms"], queryFn: () => api<BrfRecord[]>("/brf/forms") });
  const tracking = useQuery({ queryKey: ["brf", "tracking"], queryFn: () => api<BrfTracking>("/brf/tracking") });

  const productRows = useMemo(() => {
    return (products.data?.items ?? []).map((p) => {
      const pts = Number(p.current_pts ?? p.current_ptr ?? 0);
      const qMap = qtys[p.id] ?? {};
      const totalQty = Object.values(qMap).reduce((a, b) => a + (Number(b) || 0), 0);
      const totalPts = totalQty * pts;
      return { product: p, pts, qMap, totalQty, totalPts };
    });
  }, [products.data?.items, qtys]);

  const currentSupport = useMemo(() => productRows.reduce((s, r) => s + r.totalPts, 0), [productRows]);
  const lastMonthNum = Number(lastMonthSupport || 0);
  const potentialNum = Number(businessPotential || 0);
  const increment = currentSupport - lastMonthNum;
  const achievementPct = potentialNum > 0 ? (currentSupport / potentialNum) * 100 : 0;

  const isManagerOrAdmin = ["admin", "super_admin", "manager"].includes(user?.role ?? "");

  function setCellQty(productId: string, chemistIdx: number, val: string) {
    const num = Math.max(0, parseInt(val || "0", 10) || 0);
    setQtys((prev) => ({
      ...prev,
      [productId]: { ...(prev[productId] ?? {}), [String(chemistIdx)]: num },
    }));
  }

  async function saveBrf(status: "draft" | "submitted") {
    if (!doctorId) {
      toast({ title: "Please select a doctor", tone: "error" });
      return;
    }
    const activeChemists = chemists.filter((c) => c.chemist_name.trim());
    if (activeChemists.length === 0) {
      toast({ title: "Enter at least one chemist column", tone: "error" });
      return;
    }
    const activeItems: BrfItemRow[] = productRows
      .filter((r) => r.totalQty > 0)
      .map((r) => ({
        product_id: r.product.id,
        product_name: r.product.name,
        pts_snapshot: r.pts,
        chemist_quantities: r.qMap,
      }));

    if (activeItems.length === 0) {
      toast({ title: "Enter quantity for at least one product", tone: "error" });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        doctor_id: doctorId,
        brf_month: brfMonth,
        period_label: periodLabel,
        business_potential: Number(businessPotential || 0),
        last_month_support: Number(lastMonthSupport || 0),
        remarks: remarks || null,
        status,
        chemists: activeChemists,
        items: activeItems,
      };
      if (editingBrfId) {
        await api(`/brf/forms/${editingBrfId}/resubmit`, { method: "POST", body: JSON.stringify(payload) });
        toast({ title: "BRF resubmitted", tone: "success" });
        setEditingBrfId(null);
      } else {
        await api("/brf/forms", { method: "POST", body: JSON.stringify(payload) });
        toast({ title: status === "draft" ? "BRF saved as draft" : "BRF submitted", tone: "success" });
      }
      await qc.invalidateQueries({ queryKey: ["brf"] });
      setQtys({});
      setTab("list");
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Failed to save BRF", tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function reviewBrf(id: string, status: "approved" | "rejected" | "returned_for_correction") {
    await api(`/brf/forms/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ status, approval_comments: reviewComments[id] || null }),
    });
    toast({ title: `BRF ${status.replaceAll("_", " ")}`, tone: "success" });
    await qc.invalidateQueries({ queryKey: ["brf"] });
  }

  function loadForResubmit(r: BrfRecord) {
    setEditingBrfId(r.id);
    setDoctorId(r.doctor_id);
    setBrfMonth(r.brf_month || new Date().toISOString().slice(0, 7));
    setPeriodLabel(r.period_label || "MONTH(1-25TH)");
    setBusinessPotential(String(r.business_potential || 0));
    setLastMonthSupport(String(r.last_month_support || 0));
    setRemarks(r.remarks || "");
    setChemists(r.chemists.length ? r.chemists : [EMPTY_CHEMIST(1)]);
    const nextQ: Record<string, Record<string, number>> = {};
    r.items.forEach((it) => {
      if (it.product_id) nextQ[it.product_id] = it.chemist_quantities || {};
    });
    setQtys(nextQ);
    setTab("form");
  }

  async function handleCsvPreview(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    const token = getToken();
    const res = await fetch("/api/brf/import-preview", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    if (!res.ok) {
      toast({ title: "Failed to parse BRF CSV", tone: "error" });
      return;
    }
    const json = await res.json();
    setImportPreview(json);
  }

  async function confirmImportAll() {
    if (!importPreview) return;
    let saved = 0;
    for (const blk of importPreview.blocks) {
      if (!blk.doctor_id || !blk.items.length) continue;
      await api("/brf/forms", {
        method: "POST",
        body: JSON.stringify({
          doctor_id: blk.doctor_id,
          brf_month: brfMonth,
          period_label: "MONTH(1-25TH)",
          speciality: blk.speciality,
          business_potential: blk.business_potential,
          last_month_support: blk.last_month_support,
          status: "submitted",
          chemists: blk.chemists,
          items: blk.items,
        }),
      });
      saved += 1;
    }
    toast({ title: `Imported ${saved} BRF form(s)`, tone: "success" });
    setImportPreview(null);
    await qc.invalidateQueries({ queryKey: ["brf"] });
    setTab("list");
  }

  return (
    <AppShell>
      <PageHeader
        title="Doctor BRF & Tracking"
        description="Doctor × Chemist × Product PTS matrix with historical PTS lock, increment & potential achievement tracking, approvals, and CSV grid export."
      />

      <div className="mb-5 flex flex-wrap gap-2">
        {[
          { key: "form", label: editingBrfId ? "Resubmit BRF" : "New BRF (Business Format)" },
          { key: "list", label: `BRF Forms (${brfs.data?.length ?? 0})` },
          { key: "tracking", label: "BRF Tracking & Analysis" },
          { key: "import", label: "Import BRF CSV" },
        ].map((t) => (
          <Button key={t.key} variant={tab === t.key ? "primary" : "secondary"} size="sm" onClick={() => setTab(t.key as typeof tab)}>
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "form" && (
        <Card className="p-5">
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="text-xs font-semibold text-slate-600">Name of the Dr. *</label>
              <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm">
                <option value="">Select Doctor...</option>
                {(doctors.data?.items ?? []).map((d) => (
                  <option key={d.id} value={d.id}>{d.name} {d.speciality ? `(${d.speciality})` : ""}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">BRF Month</label>
              <input type="month" value={brfMonth} onChange={(e) => setBrfMonth(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Period</label>
              <input value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Business Potential (Rs.)</label>
              <input type="number" min="0" value={businessPotential} onChange={(e) => setBusinessPotential(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Last Month Support (Rs.)</label>
              <input type="number" min="0" value={lastMonthSupport} onChange={(e) => setLastMonthSupport(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm" />
            </div>
          </div>

          <div className="mb-4 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-4">
            <div><span className="text-[11px] font-bold uppercase text-slate-500">Current Support</span><div className="text-lg font-black text-brand-700">Rs. {currentSupport.toFixed(2)}</div></div>
            <div><span className="text-[11px] font-bold uppercase text-slate-500">Last Month</span><div className="text-lg font-bold text-slate-800">Rs. {lastMonthNum.toFixed(2)}</div></div>
            <div><span className="text-[11px] font-bold uppercase text-slate-500">Increment</span><div className={`text-lg font-black ${increment >= 0 ? "text-emerald-700" : "text-rose-600"}`}>Rs. {increment.toFixed(2)}</div></div>
            <div><span className="text-[11px] font-bold uppercase text-slate-500">Achievement %</span><div className="text-lg font-black text-indigo-700">{achievementPct.toFixed(1)}%</div></div>
          </div>

          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">Chemist Columns & Product PTS Matrix</h3>
            <Button variant="secondary" size="sm" onClick={() => setChemists((c) => [...c, EMPTY_CHEMIST(c.length + 1)])}>
              <Plus size={14} /> Add Chemist {chemists.length + 1}
            </Button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-700">
                <tr>
                  <th className="p-2">SL</th>
                  <th className="min-w-[160px] p-2">Product / Chemist</th>
                  <th className="p-2">PTS (Rs.)</th>
                  {chemists.map((c, idx) => (
                    <th key={c.chemist_index} className="min-w-[140px] border-l border-slate-200 p-2">
                      <div className="mb-1 font-bold text-brand-700">Chemist {c.chemist_index}</div>
                      <input
                        placeholder="Chemist Name *"
                        value={c.chemist_name}
                        onChange={(e) => setChemists((prev) => prev.map((x, i) => (i === idx ? { ...x, chemist_name: e.target.value } : x)))}
                        className="mb-1 w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                      />
                      <input
                        placeholder="Place & Area"
                        value={c.place_area}
                        onChange={(e) => setChemists((prev) => prev.map((x, i) => (i === idx ? { ...x, place_area: e.target.value } : x)))}
                        className="mb-1 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      />
                      <input
                        placeholder="Stockist"
                        value={c.stockist_name}
                        onChange={(e) => setChemists((prev) => prev.map((x, i) => (i === idx ? { ...x, stockist_name: e.target.value } : x)))}
                        className="mb-1 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      />
                      <input
                        placeholder="Patients/Mo"
                        value={c.patients_served_per_month}
                        onChange={(e) => setChemists((prev) => prev.map((x, i) => (i === idx ? { ...x, patients_served_per_month: e.target.value } : x)))}
                        className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      />
                    </th>
                  ))}
                  <th className="border-l border-slate-200 p-2">TOTAL QTY</th>
                  <th className="p-2">TOTAL PTS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {productRows.map((row, idx) => (
                  <tr key={row.product.id}>
                    <td className="p-2 text-slate-500">{idx + 1}</td>
                    <td className="p-2 font-semibold text-slate-900">{row.product.name}</td>
                    <td className="p-2 font-mono">{row.pts.toFixed(2)}</td>
                    {chemists.map((c) => (
                      <td key={c.chemist_index} className="border-l border-slate-100 p-1.5">
                        <input
                          type="number"
                          min="0"
                          value={row.qMap[String(c.chemist_index)] || ""}
                          onChange={(e) => setCellQty(row.product.id, c.chemist_index, e.target.value)}
                          placeholder="0"
                          className="w-full rounded border border-slate-200 px-2 py-1 text-center text-xs"
                        />
                      </td>
                    ))}
                    <td className="border-l border-slate-200 p-2 font-bold">{row.totalQty}</td>
                    <td className="p-2 font-bold text-brand-700">{row.totalPts.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="BRF remarks..." className="min-w-[260px] flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <div className="flex gap-2">
              <Button variant="secondary" disabled={submitting} onClick={() => void saveBrf("draft")}>Save Draft</Button>
              <Button disabled={submitting} onClick={() => void saveBrf("submitted")}>{submitting ? "Submitting..." : editingBrfId ? "Resubmit BRF" : "Submit BRF"}</Button>
            </div>
          </div>
        </Card>
      )}

      {tab === "list" && (
        <div className="space-y-4">
          {(brfs.data ?? []).map((b) => (
            <Card key={b.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{b.doctor_name ?? "Doctor"}</h3>
                    <Badge tone={b.status === "approved" ? "green" : b.status === "rejected" ? "red" : "amber"}>{b.status}</Badge>
                    {b.resubmission_count > 0 && <Badge tone="blue">Resubmitted ×{b.resubmission_count}</Badge>}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    Month: <b>{b.brf_month || b.brf_date}</b> · MR: <b>{b.user_name ?? "-"}</b> · Chemists: <b>{b.chemists.length}</b> · Products: <b>{b.items.length}</b>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => void downloadBinary(`/brf/forms/${b.id}/export.csv`, `brf-${b.brf_month || "form"}.csv`)}>
                    <Download size={14} /> Export Grid CSV
                  </Button>
                  {(b.status === "returned_for_correction" || b.status === "rejected" || b.status === "draft") && (
                    <Button variant="secondary" size="sm" onClick={() => loadForResubmit(b)}>
                      <RotateCcw size={14} /> Edit / Resubmit
                    </Button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-4">
                <div>Potential: <b>Rs. {Number(b.business_potential || 0).toFixed(2)}</b></div>
                <div>Last Month: <b>Rs. {Number(b.last_month_support || 0).toFixed(2)}</b></div>
                <div>Current Support: <b className="text-brand-700">Rs. {Number(b.current_support || 0).toFixed(2)}</b></div>
                <div>Increment / Ach: <b>Rs. {Number(b.increment_amount || 0).toFixed(2)} ({Number(b.achievement_pct || 0).toFixed(1)}%)</b></div>
              </div>

              {b.approval_comments && <p className="mt-2 text-xs font-medium text-slate-700">Review Comment: {b.approval_comments}</p>}

              {isManagerOrAdmin && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <input
                    placeholder="Approval / correction comment..."
                    value={reviewComments[b.id] ?? ""}
                    onChange={(e) => setReviewComments((p) => ({ ...p, [b.id]: e.target.value }))}
                    className="min-w-[220px] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                  />
                  <Button size="sm" onClick={() => void reviewBrf(b.id, "approved")}><CheckCircle2 size={14} /> Approve</Button>
                  <Button variant="secondary" size="sm" onClick={() => void reviewBrf(b.id, "returned_for_correction")}><RotateCcw size={14} /> Return</Button>
                  <Button variant="danger" size="sm" onClick={() => void reviewBrf(b.id, "rejected")}><XCircle size={14} /> Reject</Button>
                </div>
              )}
            </Card>
          ))}
          {(brfs.data ?? []).length === 0 && <Card className="p-8 text-center text-sm text-slate-500">No BRF forms submitted yet.</Card>}
        </div>
      )}

      {tab === "tracking" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="p-5">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Month-wise Comparison</h3>
            <div className="space-y-2 text-xs">
              {(tracking.data?.month_comparison ?? []).map((m) => (
                <div key={m.month} className="rounded-lg border border-slate-100 p-2.5">
                  <div className="flex justify-between font-bold"><span>{m.month}</span><span>{m.forms} BRFs</span></div>
                  <div className="mt-1 text-slate-600">Support: Rs. {m.current_support.toFixed(2)} | Incr: Rs. {m.increment.toFixed(2)}</div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Product-wise Analysis</h3>
            <div className="space-y-2 text-xs">
              {(tracking.data?.product_analysis ?? []).slice(0, 15).map((p) => (
                <div key={p.product_name} className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span className="font-medium">{p.product_name} ({p.total_qty})</span>
                  <span className="font-bold text-brand-700">Rs. {p.total_pts_value.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Chemist-wise Analysis</h3>
            <div className="space-y-2 text-xs">
              {(tracking.data?.chemist_analysis ?? []).slice(0, 15).map((c) => (
                <div key={c.chemist_name} className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span className="font-medium">{c.chemist_name} ({c.total_qty})</span>
                  <span className="font-bold text-emerald-700">Rs. {c.total_pts_value.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === "import" && (
        <Card className="p-5">
          <h3 className="mb-2 flex items-center gap-2 text-base font-bold text-slate-900"><FileSpreadsheet size={18} /> Import BUSINESS FORMAT CSV</h3>
          <p className="mb-4 text-xs text-slate-600">Upload your BRF CSV file to validate Doctor, Chemist, and Product matches before saving.</p>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brand-600 bg-white px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">
            <Upload size={15} /> Choose BRF CSV File
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvPreview} />
          </label>
          {importPreview && (
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold">Parsed {importPreview.blocks_found} BRF block(s)</div>
                <Button size="sm" onClick={() => void confirmImportAll()}>Confirm & Save Validated BRFs</Button>
              </div>
              {importPreview.blocks.map((blk, i) => (
                <div key={i} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="font-bold">{blk.doctor_name} ({blk.speciality || "-"}) — {blk.chemists.length} chemists, {blk.items.length} active products</div>
                  {blk.warnings.length > 0 && <div className="mt-1 text-amber-700">{blk.warnings.join("; ")}</div>}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </AppShell>
  );
}
