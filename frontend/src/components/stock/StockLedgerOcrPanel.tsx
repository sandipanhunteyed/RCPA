"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, Layers, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { api, getToken } from "@/lib/api";
import type { Page as PageType, Product } from "@/types/master";

type Retailer = { id: string; name: string };

type LedgerSummary = {
  retailer_id: string | null;
  product_name: string;
  batch_number: string | null;
  opening: number;
  purchases: number;
  sales: number;
  returns: number;
  expiry: number;
  damaged: number;
  transfers_net: number;
  adjustments: number;
  closing_stock: number;
};

type OcrPreviewRow = {
  raw_line: string;
  product_id: string | null;
  product_name: string;
  batch_number: string;
  transaction_type: string;
  quantity: number;
  unit_rate: number;
  confidence: string;
};

export function StockLedgerOcrPanel() {
  const qc = useQueryClient();
  const [retailerId, setRetailerId] = useState("");
  const [productId, setProductId] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [txType, setTxType] = useState("opening");
  const [qty, setQty] = useState("");
  const [remarks, setRemarks] = useState("");

  const [ocrPreview, setOcrPreview] = useState<OcrPreviewRow[] | null>(null);
  const [ocrEngine, setOcrEngine] = useState("");

  const retailers = useQuery({ queryKey: ["retailers", "ledger"], queryFn: () => api<PageType<Retailer>>("/retailers?page=1&size=200") });
  const products = useQuery({ queryKey: ["products", "ledger"], queryFn: () => api<PageType<Product>>("/products?page=1&size=200") });
  const ledger = useQuery({
    queryKey: ["stock-ledger", retailerId],
    queryFn: () => api<{ summary: LedgerSummary[]; transactions: { id: string; product_name: string; batch_number: string | null; transaction_type: string; quantity: number; source: string; transaction_date: string }[] }>(`/stock-ledger${retailerId ? `?retailer_id=${retailerId}` : ""}`),
  });

  async function addManualEntry(e: React.FormEvent) {
    e.preventDefault();
    const prod = (products.data?.items ?? []).find((p) => p.id === productId);
    if (!prod || !qty) {
      toast({ title: "Select product and quantity", tone: "error" });
      return;
    }
    await api("/stock-ledger", {
      method: "POST",
      body: JSON.stringify({
        retailer_id: retailerId || null,
        product_id: prod.id,
        product_name: prod.name,
        batch_number: batchNumber || null,
        transaction_type: txType,
        quantity: Number(qty),
        unit_rate: Number(prod.current_pts ?? prod.current_ptr ?? 0),
        source: "manual",
        remarks: remarks || null,
      }),
    });
    toast({ title: "Stock ledger entry saved", tone: "success" });
    setQty("");
    setBatchNumber("");
    setRemarks("");
    await qc.invalidateQueries({ queryKey: ["stock-ledger"] });
  }

  async function handleOcrUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    const token = getToken();
    const res = await fetch("/api/stock-statements/ocr-extract", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    if (!res.ok) {
      toast({ title: "OCR extraction failed", tone: "error" });
      return;
    }
    const json = await res.json();
    setOcrEngine(json.ocr_engine);
    setOcrPreview(json.items || []);
    toast({ title: "OCR extracted — review & edit quantities before confirming", tone: "success" });
  }

  async function confirmOcr() {
    if (!ocrPreview) return;
    const res = await api<{ saved_count: number }>("/stock-ledger/confirm-ocr", {
      method: "POST",
      body: JSON.stringify({
        retailer_id: retailerId || null,
        items: ocrPreview.filter((r) => Number(r.quantity) > 0),
      }),
    });
    toast({ title: `Saved ${res.saved_count} verified OCR stock record(s)`, tone: "success" });
    setOcrPreview(null);
    await qc.invalidateQueries({ queryKey: ["stock-ledger"] });
  }

  return (
    <Card className="mt-6 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Layers size={17} className="text-brand-600" /> Stockist Stock Ledger & Admin Image OCR
          </h2>
          <p className="text-xs text-slate-500">
            Closing Stock = Opening + Purchases - Sales + Adjustments (returns, expiry, damaged, transfers recorded separately).
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brand-600 bg-white px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50">
          <Camera size={14} /> Upload Stock Sheet / Invoice (OCR)
          <input type="file" accept="image/*,.csv,.txt" className="hidden" onChange={handleOcrUpload} />
        </label>
      </div>

      {ocrPreview && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-amber-900">OCR Preview ({ocrEngine}) — Review & Edit Before Posting</span>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setOcrPreview(null)}>Cancel</Button>
              <Button size="sm" onClick={() => void confirmOcr()}><CheckCircle2 size={14} /> Confirm & Post to Ledger</Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-amber-200 text-amber-900">
                  <th className="py-1.5 pr-2">Product</th>
                  <th className="py-1.5 pr-2">Batch</th>
                  <th className="py-1.5 pr-2">Type</th>
                  <th className="py-1.5 pr-2">Qty</th>
                  <th className="py-1.5">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {ocrPreview.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 pr-2 font-semibold">{row.product_name}</td>
                    <td className="py-1.5 pr-2">
                      <input
                        value={row.batch_number}
                        onChange={(e) => setOcrPreview((p) => p?.map((x, i) => (i === idx ? { ...x, batch_number: e.target.value } : x)) ?? null)}
                        placeholder="Batch"
                        className="w-24 rounded border border-amber-200 bg-white px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <select
                        value={row.transaction_type}
                        onChange={(e) => setOcrPreview((p) => p?.map((x, i) => (i === idx ? { ...x, transaction_type: e.target.value } : x)) ?? null)}
                        className="rounded border border-amber-200 bg-white px-2 py-1 text-xs"
                      >
                        <option value="opening">Opening</option>
                        <option value="purchase">Purchase</option>
                        <option value="sale">Sale</option>
                        <option value="return">Return</option>
                        <option value="expiry">Expiry</option>
                        <option value="damaged">Damaged</option>
                        <option value="transfer_in">Transfer In</option>
                        <option value="transfer_out">Transfer Out</option>
                      </select>
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        type="number"
                        min="0"
                        value={row.quantity}
                        onChange={(e) => setOcrPreview((p) => p?.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) } : x)) ?? null)}
                        className="w-20 rounded border border-amber-200 bg-white px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="py-1.5"><Badge tone="amber">{row.confidence}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <form onSubmit={addManualEntry} className="mb-5 grid gap-2.5 sm:grid-cols-6">
        <select value={retailerId} onChange={(e) => setRetailerId(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs">
          <option value="">All / Company Stockist</option>
          {(retailers.data?.items ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs">
          <option value="">Select Product *</option>
          {(products.data?.items ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} placeholder="Batch No" className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs" />
        <select value={txType} onChange={(e) => setTxType(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs">
          <option value="opening">Opening</option>
          <option value="purchase">Purchase (+)</option>
          <option value="sale">Sale (-)</option>
          <option value="return">Return (+)</option>
          <option value="expiry">Expiry (-)</option>
          <option value="damaged">Damaged (-)</option>
          <option value="transfer_in">Transfer In (+)</option>
          <option value="transfer_out">Transfer Out (-)</option>
          <option value="adjustment">Adjustment</option>
        </select>
        <input type="number" step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qty *" className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs" />
        <Button type="submit" size="sm"><Plus size={14} /> Add Entry</Button>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">Product / Batch</th>
              <th className="py-2 pr-3">Opening</th>
              <th className="py-2 pr-3">Purchases</th>
              <th className="py-2 pr-3">Sales</th>
              <th className="py-2 pr-3">Ret / Exp / Dmg / Trf</th>
              <th className="py-2">Closing Stock</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(ledger.data?.summary ?? []).map((s, idx) => (
              <tr key={idx}>
                <td className="py-2 pr-3 font-semibold">{s.product_name} {s.batch_number ? `(${s.batch_number})` : ""}</td>
                <td className="py-2 pr-3">{s.opening}</td>
                <td className="py-2 pr-3 text-emerald-700">+{s.purchases}</td>
                <td className="py-2 pr-3 text-rose-600">-{s.sales}</td>
                <td className="py-2 pr-3 text-slate-600">R:{s.returns} E:{s.expiry} D:{s.damaged} T:{s.transfers_net}</td>
                <td className="py-2 font-black text-brand-700">{s.closing_stock}</td>
              </tr>
            ))}
            {(ledger.data?.summary ?? []).length === 0 && (
              <tr><td colSpan={6} className="py-6 text-center text-slate-500">No stock ledger transactions yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
