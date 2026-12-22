"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, Layers, Plus, Printer, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { api, getToken } from "@/lib/api";
import type { Page as PageType, Product } from "@/types/master";

type Retailer = { id: string; name: string; address?: string | null; phone?: string | null; gst?: string | null };

type LedgerSummary = {
  retailer_id: string | null;
  product_id: string | null;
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
  unit_rate?: number;
};

type OcrPreviewRow = {
  raw_line: string;
  product_id: string | null;
  product_name: string;
  pack_size: string;
  batch_number: string;
  opening_stock: number;
  purchases: number;
  sale_return: number;
  repl_in: number;
  sales: number;
  purchase_return: number;
  repl_out: number;
  scrap_qty: number;
  unit_rate: number;
};

export function StockLedgerOcrPanel() {
  const qc = useQueryClient();
  const [retailerId, setRetailerId] = useState("");
  const [divisionName, setDivisionName] = useState("ASSENTUS");
  const [periodFrom, setPeriodFrom] = useState(() => new Date().toISOString().slice(0, 8) + "01");
  const [periodTo, setPeriodTo] = useState(() => new Date().toISOString().slice(0, 10));

  const [productId, setProductId] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [txType, setTxType] = useState("opening");
  const [qty, setQty] = useState("");
  const [remarks, setRemarks] = useState("");

  const [ocrPreview, setOcrPreview] = useState<OcrPreviewRow[] | null>(null);
  const [ocrEngine, setOcrEngine] = useState("");
  const [ocrScanning, setOcrScanning] = useState(false);
  const [ocrPosting, setOcrPosting] = useState(false);
  const [ocrMeta, setOcrMeta] = useState<{
    detected_party_name?: string | null;
    detected_phone?: string | null;
    detected_gstin?: string | null;
    detected_period_from?: string | null;
    detected_period_to?: string | null;
  } | null>(null);

  const retailers = useQuery({ queryKey: ["retailers", "ledger"], queryFn: () => api<PageType<Retailer>>("/retailers?page=1&size=200") });
  const products = useQuery({ queryKey: ["products", "ledger"], queryFn: () => api<PageType<Product>>("/products?page=1&size=200") });
  const ledger = useQuery({
    queryKey: ["stock-ledger", retailerId],
    queryFn: () => api<{ summary: LedgerSummary[] }>(`/stock-ledger?retailer_id=${retailerId}`),
    enabled: Boolean(retailerId),
  });

  const selectedParty = useMemo(
    () => (retailers.data?.items ?? []).find((r) => r.id === retailerId) ?? null,
    [retailers.data?.items, retailerId],
  );

  const productMeta = useMemo(() => {
    const map = new Map<string, Product>();
    (products.data?.items ?? []).forEach((p) => map.set(p.name.toLowerCase(), p));
    return map;
  }, [products.data?.items]);

  const sheetRows = useMemo(() => {
    if (!retailerId) return [];
    return (ledger.data?.summary ?? []).map((s) => {
      const p = productMeta.get(s.product_name.toLowerCase());
      const pack = (p as { pack?: string; unit_of_measure?: string } | undefined)?.pack || (p as { unit_of_measure?: string } | undefined)?.unit_of_measure || "10'S";
      const rate = Number(p?.current_pts ?? p?.current_ptr ?? s.unit_rate ?? 0);
      const saleRet = s.returns;
      const replIn = Math.max(0, s.transfers_net);
      const totalStock = s.opening + s.purchases + saleRet + replIn;
      const purRet = 0;
      const replOut = Math.max(0, -s.transfers_net);
      const scrap = s.expiry + s.damaged;
      const closing = totalStock - s.sales - purRet - replOut - scrap + (s.adjustments - saleRet - s.transfers_net + scrap);
      const reorder = Math.round(s.sales * 1.5);
      return {
        product_name: s.product_name,
        pack,
        rate,
        opening: s.opening,
        purchases: s.purchases,
        saleRet,
        replIn,
        totalStock,
        sales: s.sales,
        purRet,
        replOut,
        closing,
        reorder,
        scrap,
      };
    });
  }, [ledger.data?.summary, productMeta]);

  const totals = useMemo(() => {
    return sheetRows.reduce(
      (a, r) => {
        a.opening += r.opening;
        a.purchases += r.purchases;
        a.saleRet += r.saleRet;
        a.replIn += r.replIn;
        a.totalStock += r.totalStock;
        a.sales += r.sales;
        a.purRet += r.purRet;
        a.replOut += r.replOut;
        a.closing += r.closing;
        a.reorder += r.reorder;
        a.scrap += r.scrap;
        a.openingVal += r.opening * r.rate;
        a.purchasesVal += r.purchases * r.rate;
        a.totalStockVal += r.totalStock * r.rate;
        a.salesVal += r.sales * r.rate;
        a.closingVal += r.closing * r.rate;
        return a;
      },
      { opening: 0, purchases: 0, saleRet: 0, replIn: 0, totalStock: 0, sales: 0, purRet: 0, replOut: 0, closing: 0, reorder: 0, scrap: 0, openingVal: 0, purchasesVal: 0, totalStockVal: 0, salesVal: 0, closingVal: 0 },
    );
  }, [sheetRows]);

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

  async function extractImageTextWithAutoRotate(file: File): Promise<string> {
    if (!file.type.startsWith("image/")) return "";
    const { createWorker } = await import("tesseract.js");
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imgUrl;
      });
      const renderRotated = (deg: number): HTMLCanvasElement => {
        const canvas = document.createElement("canvas");
        const swap = deg === 90 || deg === 270;
        const maxDim = 1800;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        canvas.width = swap ? h : w;
        canvas.height = swap ? w : h;
        const ctx = canvas.getContext("2d")!;
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((deg * Math.PI) / 180);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        return canvas;
      };
      const worker = await createWorker("eng");
      try {
        let bestText = "";
        let bestScore = -1;
        for (const deg of [0, 270, 90, 180]) {
          const canvas = renderRotated(deg);
          const { data } = await worker.recognize(canvas);
          const txt = (data.text || "").trim();
          const packHits = (txt.match(/\b(\d+\s*['’]?[sS]|\d+\s*(?:GM|ML)|TUBE|BOTTLE)\b/gi) || []).length;
          const wordHits = (txt.match(/[A-Za-z]{3,}/g) || []).length;
          const score = packHits * 25 + wordHits + (data.confidence || 0) * 0.5;
          if (score > bestScore) {
            bestScore = score;
            bestText = txt;
          }
          // Stop early if 0 deg already clearly extracted a stock table
          if (deg === 0 && packHits >= 3 && wordHits >= 15) break;
        }
        return bestText;
      } finally {
        await worker.terminate();
      }
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  async function handleOcrUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrScanning(true);
    try {
      let extractedText = "";
      if (file.type.startsWith("image/")) {
        toast({ title: "Scanning stock sheet image (auto-checking orientation)...", tone: "info" });
        try {
          extractedText = await extractImageTextWithAutoRotate(file);
        } catch {
          extractedText = "";
        }
      }
      const fd = new FormData();
      fd.append("file", file);
      if (extractedText) {
        fd.append("raw_text", extractedText);
      }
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
      setOcrMeta({
        detected_party_name: json.detected_party_name,
        detected_phone: json.detected_phone,
        detected_gstin: json.detected_gstin,
        detected_period_from: json.detected_period_from,
        detected_period_to: json.detected_period_to,
      });
      if (json.detected_period_from) setPeriodFrom(json.detected_period_from);
      if (json.detected_period_to) setPeriodTo(json.detected_period_to);
      if (json.detected_party_name && !retailerId) {
        const needle = String(json.detected_party_name).toLowerCase();
        const found = (retailers.data?.items ?? []).find((r) => r.name.toLowerCase().includes(needle) || needle.includes(r.name.toLowerCase()));
        if (found) setRetailerId(found.id);
      }
      toast({ title: `Extracted ${json.items?.length ?? 0} row(s) — review & edit before confirming`, tone: "success" });
    } finally {
      setOcrScanning(false);
      e.target.value = "";
    }
  }

  async function confirmOcr() {
    if (!ocrPreview || ocrPosting) return;
    setOcrPosting(true);
    try {
      const ledgerItems: Record<string, unknown>[] = [];
      for (const r of ocrPreview) {
        const pairs: [string, number][] = [
          ["opening", r.opening_stock],
          ["purchase", r.purchases],
          ["return", r.sale_return],
          ["transfer_in", r.repl_in],
          ["sale", r.sales],
          ["purchase_return", r.purchase_return],
          ["transfer_out", r.repl_out],
          ["damaged", r.scrap_qty],
        ];
        let addedForRow = 0;
        for (const [type, val] of pairs) {
          if (Number(val) > 0) {
            ledgerItems.push({
              retailer_id: retailerId || null,
              product_id: r.product_id,
              product_name: r.product_name,
              batch_number: r.batch_number || null,
              transaction_type: type,
              quantity: Number(val),
              unit_rate: Number(r.unit_rate || 0),
              source: "ocr",
              transaction_date: periodTo || undefined,
            });
            addedForRow += 1;
          }
        }
        if (addedForRow === 0 && r.product_name.trim()) {
          ledgerItems.push({
            retailer_id: retailerId || null,
            product_id: r.product_id,
            product_name: r.product_name,
            batch_number: r.batch_number || null,
            transaction_type: "opening",
            quantity: 0,
            unit_rate: Number(r.unit_rate || 0),
            source: "ocr",
            transaction_date: periodTo || undefined,
          });
        }
      }
      const res = await api<{ saved_count: number }>("/stock-ledger/confirm-ocr", {
        method: "POST",
        body: JSON.stringify({ retailer_id: retailerId || null, items: ledgerItems }),
      });
      toast({ title: `Posted ${res.saved_count} verified OCR stock record(s)`, tone: "success" });
      setOcrPreview(null);
      setOcrMeta(null);
      await qc.invalidateQueries({ queryKey: ["stock-ledger"] });
      await qc.invalidateQueries({ queryKey: ["retailers-live-stock"] });
      await qc.invalidateQueries({ queryKey: ["company-inventory"] });
    } catch (err) {
      toast({
        title: "Failed to post OCR stock",
        description: err instanceof Error ? err.message : "Could not save stock ledger records",
        tone: "error",
      });
    } finally {
      setOcrPosting(false);
    }
  }

  return (
    <Card className="mt-6 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Layers size={17} className="text-brand-600" /> Stock &amp; Sales Analysis (Stockist Ledger &amp; Admin OCR)
          </h2>
          <p className="text-xs text-slate-500">
            Exact Stock &amp; Sales Analysis ledger format · Closing = Opening + Purchases - Sales + Adjustments.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brand-600 bg-white px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50 ${ocrScanning ? "opacity-60 pointer-events-none" : ""}`}>
            <Camera size={14} /> {ocrScanning ? "Scanning Image..." : "Upload Stock Sheet Image (OCR)"}
            <input type="file" accept="image/*,.csv,.txt,.xlsx" className="hidden" onChange={handleOcrUpload} disabled={ocrScanning} />
          </label>
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer size={14} /> Print Statement
          </Button>
        </div>
      </div>

      {ocrPreview && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 print:hidden">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-amber-900">OCR Preview ({ocrEngine}) — Verify &amp; Edit Full Stockist Details Before Posting</span>
              {(ocrMeta?.detected_party_name || ocrMeta?.detected_phone || ocrMeta?.detected_gstin) && (
                <p className="mt-0.5 text-[11px] text-amber-800">
                  Detected from sheet:{" "}
                  <strong>{ocrMeta.detected_party_name || "Unknown Party"}</strong>
                  {ocrMeta.detected_phone ? ` · Ph: ${ocrMeta.detected_phone}` : ""}
                  {ocrMeta.detected_gstin ? ` · GSTIN: ${ocrMeta.detected_gstin}` : ""}
                  {ocrMeta.detected_period_from && ocrMeta.detected_period_to
                    ? ` · Period: ${ocrMeta.detected_period_from} to ${ocrMeta.detected_period_to}`
                    : ""}
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => { setOcrPreview(null); setOcrMeta(null); }}>Cancel</Button>
              <Button size="sm" disabled={ocrPosting} onClick={() => void confirmOcr()}>
                <CheckCircle2 size={14} /> {ocrPosting ? "Posting..." : "Confirm & Post"}
              </Button>
            </div>
          </div>

          <div className="mb-3 grid gap-2 rounded-lg border border-amber-200/80 bg-white/90 p-3 sm:grid-cols-4">
            <label className="text-[11px] font-semibold text-slate-700 sm:col-span-2">
              Stockist / Party Name *
              <select
                value={retailerId}
                onChange={(e) => setRetailerId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-normal text-slate-900"
              >
                <option value="">Select Stockist / Party...</option>
                {(retailers.data?.items ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}{r.phone ? ` (${r.phone})` : ""}
                  </option>
                ))}
              </select>
              {selectedParty && (
                <span className="mt-1 block text-[10px] font-normal text-slate-500">
                  {[selectedParty.address, selectedParty.phone ? `Ph: ${selectedParty.phone}` : "", selectedParty.gst ? `GSTIN: ${selectedParty.gst}` : ""].filter(Boolean).join(" · ")}
                </span>
              )}
            </label>
            <label className="text-[11px] font-semibold text-slate-700">
              Division
              <input
                value={divisionName}
                onChange={(e) => setDivisionName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-normal text-slate-900"
              />
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="text-[11px] font-semibold text-slate-700">
                From
                <input
                  type="date"
                  value={periodFrom}
                  onChange={(e) => setPeriodFrom(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-200 bg-white px-1.5 py-1.5 text-[11px] font-normal text-slate-900"
                />
              </label>
              <label className="text-[11px] font-semibold text-slate-700">
                To
                <input
                  type="date"
                  value={periodTo}
                  onChange={(e) => setPeriodTo(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-200 bg-white px-1.5 py-1.5 text-[11px] font-normal text-slate-900"
                />
              </label>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead>
                <tr className="border-b border-amber-200 text-amber-900">
                  <th className="p-1.5">ITEM DESCRIPTION</th>
                  <th className="p-1.5">PACK</th>
                  <th className="p-1.5">OPENING</th>
                  <th className="p-1.5">PURCHASES</th>
                  <th className="p-1.5">SALE RET</th>
                  <th className="p-1.5">REPL IN</th>
                  <th className="p-1.5 text-right">TOTAL</th>
                  <th className="p-1.5">SALES</th>
                  <th className="p-1.5">PUR. RET</th>
                  <th className="p-1.5">REPL OUT</th>
                  <th className="p-1.5 text-right">CLOSING</th>
                  <th className="p-1.5">SCRAP</th>
                  <th className="p-1.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {ocrPreview.map((row, idx) => {
                  const rowTotal = Number(row.opening_stock || 0) + Number(row.purchases || 0) + Number(row.sale_return || 0) + Number(row.repl_in || 0);
                  const rowClosing = rowTotal - Number(row.sales || 0) - Number(row.purchase_return || 0) - Number(row.repl_out || 0) - Number(row.scrap_qty || 0);
                  return (
                  <tr key={idx}>
                    <td className="p-1">
                      <input
                        value={row.product_name}
                        onChange={(e) => setOcrPreview((p) => p?.map((x, i) => (i === idx ? { ...x, product_name: e.target.value } : x)) ?? null)}
                        className="w-36 rounded border border-amber-200 bg-white px-1.5 py-1 text-[11px] font-semibold"
                      />
                    </td>
                    <td className="p-1">
                      <input
                        value={row.pack_size}
                        onChange={(e) => setOcrPreview((p) => p?.map((x, i) => (i === idx ? { ...x, pack_size: e.target.value } : x)) ?? null)}
                        className="w-16 rounded border border-amber-200 bg-white px-1.5 py-1 text-[11px]"
                      />
                    </td>
                    {(["opening_stock", "purchases", "sale_return", "repl_in"] as const).map((field) => (
                      <td key={field} className="p-1">
                        <input
                          type="number"
                          min="0"
                          value={row[field]}
                          onChange={(e) => setOcrPreview((p) => p?.map((x, i) => (i === idx ? { ...x, [field]: Number(e.target.value) } : x)) ?? null)}
                          className="w-14 rounded border border-amber-200 bg-white px-1 py-1 text-center text-[11px]"
                        />
                      </td>
                    ))}
                    <td className="p-1 text-right font-mono font-semibold text-slate-800">{rowTotal}</td>
                    {(["sales", "purchase_return", "repl_out"] as const).map((field) => (
                      <td key={field} className="p-1">
                        <input
                          type="number"
                          min="0"
                          value={row[field]}
                          onChange={(e) => setOcrPreview((p) => p?.map((x, i) => (i === idx ? { ...x, [field]: Number(e.target.value) } : x)) ?? null)}
                          className="w-14 rounded border border-amber-200 bg-white px-1 py-1 text-center text-[11px]"
                        />
                      </td>
                    ))}
                    <td className="p-1 text-right font-mono font-bold text-emerald-700">{rowClosing}</td>
                    <td className="p-1">
                      <input
                        type="number"
                        min="0"
                        value={row.scrap_qty}
                        onChange={(e) => setOcrPreview((p) => p?.map((x, i) => (i === idx ? { ...x, scrap_qty: Number(e.target.value) } : x)) ?? null)}
                        className="w-14 rounded border border-amber-200 bg-white px-1 py-1 text-center text-[11px]"
                      />
                    </td>
                    <td className="p-1">
                      <button
                        type="button"
                        onClick={() => setOcrPreview((p) => p?.filter((_, i) => i !== idx) ?? null)}
                        className="rounded p-1 text-rose-600 hover:bg-rose-50"
                        title="Remove row"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                );})}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <form onSubmit={addManualEntry} className="mb-5 grid gap-2.5 sm:grid-cols-6 print:hidden">
        <select value={retailerId} onChange={(e) => setRetailerId(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs">
          <option value="">Select Stockist...</option>
          {(retailers.data?.items ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs">
          <option value="">Select Product *</option>
          {(products.data?.items ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input value={divisionName} onChange={(e) => setDivisionName(e.target.value)} placeholder="Division (ASSENTUS)" className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs" />
        <select value={txType} onChange={(e) => setTxType(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs">
          <option value="opening">Opening Stock</option>
          <option value="purchase">Purchases (+)</option>
          <option value="sale">Sales (-)</option>
          <option value="return">Sale Return (+)</option>
          <option value="expiry">Expiry (-)</option>
          <option value="damaged">Damaged (-)</option>
          <option value="transfer_in">Repl./Others In (+)</option>
          <option value="transfer_out">Repl./Others Out (-)</option>
          <option value="adjustment">Adjustment</option>
        </select>
        <input type="number" step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qty *" className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs" />
        <Button type="submit" size="sm"><Plus size={14} /> Add Entry</Button>
      </form>

      {/* Printable / Exact Stock & Sales Analysis Sheet Header */}
      <div className="mb-3 flex flex-wrap items-start justify-between gap-4 border-b border-dashed border-slate-300 pb-3 text-xs">
        <div>
          <div className="font-mono text-sm font-bold uppercase text-slate-900">
            STOCK &amp; SALES ANALYSIS ({divisionName}) {periodFrom} - {periodTo} Reorder : Sale x 1.50
          </div>
          <div className="mt-1 flex gap-2 print:hidden">
            <input type="date" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} className="rounded border border-slate-200 px-2 py-0.5 text-[11px]" />
            <input type="date" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} className="rounded border border-slate-200 px-2 py-0.5 text-[11px]" />
          </div>
        </div>
        <div className="text-right font-mono text-[11px] text-slate-700">
          <div className="font-bold uppercase">{selectedParty?.name || "SELECT A STOCKIST"}</div>
          {selectedParty?.address && <div>{selectedParty.address}</div>}
          {selectedParty?.phone && <div>Phone : {selectedParty.phone}</div>}
          {selectedParty?.gst && <div>GSTIN : {selectedParty.gst}</div>}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-right font-mono text-[11px]">
          <thead>
            <tr className="border-b border-dashed border-slate-400 text-slate-700">
              <th className="py-2 pr-2 text-left">ITEM DESCRIPTION</th>
              <th className="py-2 px-1.5 text-left">PACK</th>
              <th className="py-2 px-1.5">OPENING STOCK</th>
              <th className="py-2 px-1.5">PURCHASES</th>
              <th className="py-2 px-1.5">SALE RETURN</th>
              <th className="py-2 px-1.5">REPL./OTHERS</th>
              <th className="py-2 px-1.5">TOTAL STOCK</th>
              <th className="py-2 px-1.5">SALES</th>
              <th className="py-2 px-1.5">PURCHASE RETURN</th>
              <th className="py-2 px-1.5">REPL./OTHERS</th>
              <th className="py-2 px-1.5">CLOSING STOCK</th>
              <th className="py-2 px-1.5">RE-ORDER</th>
              <th className="py-2 pl-1.5">SCRAP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sheetRows.map((r, idx) => (
              <tr key={idx}>
                <td className="py-1.5 pr-2 text-left font-semibold text-slate-900">{r.product_name}</td>
                <td className="py-1.5 px-1.5 text-left text-slate-600">{r.pack}</td>
                <td className="py-1.5 px-1.5">{r.opening}</td>
                <td className="py-1.5 px-1.5">{r.purchases}</td>
                <td className="py-1.5 px-1.5">{r.saleRet}</td>
                <td className="py-1.5 px-1.5">{r.replIn}</td>
                <td className="py-1.5 px-1.5 font-semibold">{r.totalStock}</td>
                <td className="py-1.5 px-1.5">{r.sales}</td>
                <td className="py-1.5 px-1.5">{r.purRet}</td>
                <td className="py-1.5 px-1.5">{r.replOut}</td>
                <td className="py-1.5 px-1.5 font-bold text-brand-700">{r.closing}</td>
                <td className="py-1.5 px-1.5">{r.reorder || "-"}</td>
                <td className="py-1.5 pl-1.5">{r.scrap}</td>
              </tr>
            ))}
            {sheetRows.length === 0 && (
              <tr>
                <td colSpan={13} className="py-6 text-center font-sans text-xs text-slate-500">
                  {retailerId ? "No stock ledger entries yet." : "Select a Stockist above to view their Stock & Sales Analysis."}
                </td>
              </tr>
            )}
          </tbody>
          {sheetRows.length > 0 && (
            <tfoot className="border-t border-b border-dashed border-slate-400 font-bold text-slate-900">
              <tr>
                <td className="py-1.5 pr-2 text-left">Quantity</td>
                <td />
                <td className="py-1.5 px-1.5">{totals.opening}</td>
                <td className="py-1.5 px-1.5">{totals.purchases}</td>
                <td className="py-1.5 px-1.5">{totals.saleRet}</td>
                <td className="py-1.5 px-1.5">{totals.replIn}</td>
                <td className="py-1.5 px-1.5">{totals.totalStock}</td>
                <td className="py-1.5 px-1.5">{totals.sales}</td>
                <td className="py-1.5 px-1.5">{totals.purRet}</td>
                <td className="py-1.5 px-1.5">{totals.replOut}</td>
                <td className="py-1.5 px-1.5">{totals.closing}</td>
                <td className="py-1.5 px-1.5">{totals.reorder}</td>
                <td className="py-1.5 pl-1.5">{totals.scrap}</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-2 text-left">Value in Rs.</td>
                <td />
                <td className="py-1.5 px-1.5">{totals.openingVal.toFixed(2)}</td>
                <td className="py-1.5 px-1.5">{totals.purchasesVal.toFixed(2)}</td>
                <td className="py-1.5 px-1.5">0</td>
                <td className="py-1.5 px-1.5">0</td>
                <td className="py-1.5 px-1.5">{totals.totalStockVal.toFixed(2)}</td>
                <td className="py-1.5 px-1.5">{totals.salesVal.toFixed(2)}</td>
                <td className="py-1.5 px-1.5">0</td>
                <td className="py-1.5 px-1.5">0</td>
                <td className="py-1.5 px-1.5">{totals.closingVal.toFixed(2)}</td>
                <td className="py-1.5 px-1.5">0</td>
                <td className="py-1.5 pl-1.5">0</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}
