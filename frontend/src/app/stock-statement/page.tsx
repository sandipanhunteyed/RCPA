"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Download, PackagePlus, Pencil, Printer, Upload, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { MasterImportDialog } from "@/components/masters/MasterImportDialog";
import { StockLedgerOcrPanel } from "@/components/stock/StockLedgerOcrPanel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import { me } from "@/lib/auth";
import type { MasterImportResult, Page } from "@/types/master";

type StatementItem = {
  id?: string;
  item_description: string;
  pack_size: string;
  unit_rate: number;
  opening_stock: number;
  purchases: number;
  sale_return: number;
  repl_in: number;
  total_stock?: number;
  sales: number;
  purchase_return: number;
  repl_out: number;
  closing_stock?: number;
  reorder_qty?: number;
  scrap_qty: number;
};

type Statement = {
  id: string;
  party_name: string;
  party_address: string | null;
  party_phone: string | null;
  party_email: string | null;
  party_gstin: string | null;
  division_name: string | null;
  period_from: string;
  period_to: string;
  reorder_multiplier: string | number;
  items: StatementItem[];
};

type RetailerOption = { id: string; name: string; address?: string | null; phone?: string | null };
type CompanyInfo = { id: string; name: string; phone?: string | null; email?: string | null; address?: string | null; gst?: string | null; logo_url?: string | null };
type InventoryRow = {
  product_id: string;
  name: string;
  sku: string | null;
  pack: string | null;
  unit_rate: string | number;
  opening_stock: string | number;
  purchased_stock: string | number;
  sold_qty: string | number;
  current_stock: string | number;
  reorder_level: string | number;
  stock_value: string | number;
  stock_status: "in_stock" | "low_stock" | "out_of_stock";
};

type RetailerLiveRow = {
  product_id: string;
  product_name: string;
  pack: string | null;
  unit_rate: string | number;
  party_stock?: string | number;
  company_current_stock: string | number;
  stock_status: "in_stock" | "low_stock" | "out_of_stock";
  ordered_qty: string | number;
  ordered_value: string | number;
  suggested_reorder_qty: string | number;
};

type RetailerLiveStatus = {
  retailer_id: string;
  retailer_name: string;
  phone: string | null;
  address: string | null;
  orders_count: number;
  total_ordered_qty: string | number;
  total_ordered_value: string | number;
  due_amount: string | number;
  last_order_date: string | null;
  items: RetailerLiveRow[];
};

const EMPTY_ITEM = (): StatementItem => ({
  item_description: "",
  pack_size: "10'S",
  unit_rate: 0,
  opening_stock: 0,
  purchases: 0,
  sale_return: 0,
  repl_in: 0,
  sales: 0,
  purchase_return: 0,
  repl_out: 0,
  scrap_qty: 0,
});

function computeRow(it: StatementItem, mult: number) {
  const total_stock =
    it.total_stock !== undefined
      ? Number(it.total_stock)
      : Number(it.opening_stock || 0) + Number(it.purchases || 0) + Number(it.sale_return || 0) + Number(it.repl_in || 0);
  const closing_stock =
    it.closing_stock !== undefined
      ? Number(it.closing_stock)
      : total_stock - Number(it.sales || 0) - Number(it.purchase_return || 0) - Number(it.repl_out || 0);
  const reorder_qty =
    it.reorder_qty !== undefined
      ? Number(it.reorder_qty)
      : Math.max(0, Number(it.sales || 0) * mult - closing_stock);
  return { total_stock, closing_stock, reorder_qty };
}

export default function StockStatementPage() {
  const qc = useQueryClient();
  const [companyNameOverride, setCompanyNameOverride] = useState("");
  const [retailerId, setRetailerId] = useState("");
  const [partyName, setPartyName] = useState("");
  const [partyAddress, setPartyAddress] = useState("");
  const [partyPhone, setPartyPhone] = useState("");
  const [partyGstin, setPartyGstin] = useState("");
  const [divisionName, setDivisionName] = useState("");
  const [periodFrom, setPeriodFrom] = useState(new Date().toISOString().slice(0, 8) + "01");
  const [periodTo, setPeriodTo] = useState(new Date().toLocaleDateString("en-CA"));
  const [multiplier, setMultiplier] = useState("1.50");
  const [stockSearch, setStockSearch] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [items, setItems] = useState<StatementItem[]>([EMPTY_ITEM()]);
  const [selected, setSelected] = useState<Statement | null>(null);

  const authUser = useQuery({ queryKey: ["me"], queryFn: me });
  const company = useQuery({
    queryKey: ["company-info", authUser.data?.company_id],
    queryFn: () => api<CompanyInfo>(`/companies/${authUser.data?.company_id}`),
    enabled: Boolean(authUser.data?.company_id),
  });
  const retailers = useQuery({
    queryKey: ["retailers-stock"],
    queryFn: () => api<Page<RetailerOption>>(pageUrl("/retailers", { size: 200 })),
  });
  const statements = useQuery({
    queryKey: ["stock-statements"],
    queryFn: () => api<Statement[]>("/stock-statements"),
  });
  const retailersLive = useQuery({
    queryKey: ["retailers-live-inventory", retailerId],
    queryFn: () =>
      api<RetailerLiveStatus[]>(
        retailerId ? `/stock-statements/retailers-live?retailer_id=${retailerId}` : "/stock-statements/retailers-live"
      ),
  });

  const resolvedCompanyName = companyNameOverride.trim() || company.data?.name || "RCPA Company";

  const createStatement = useMutation({
    mutationFn: () =>
      api<Statement>("/stock-statements", {
        method: "POST",
        body: JSON.stringify({
          retailer_id: retailerId || null,
          party_name: partyName,
          party_address: partyAddress || null,
          party_phone: partyPhone || null,
          party_gstin: partyGstin || null,
          division_name: divisionName || null,
          period_from: periodFrom,
          period_to: periodTo,
          reorder_multiplier: Number(multiplier || 1.5),
          items: items.filter((i) => i.item_description.trim().length > 0),
        }),
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["stock-statements"] });
      setSelected(created);
      toast({ title: "Stock statement saved", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  function updateItem(idx: number, key: keyof StatementItem, value: string) {
    setItems((prev) =>
      prev.map((row, i) =>
        i === idx
          ? { ...row, [key]: key === "item_description" || key === "pack_size" ? value : Number(value || 0) }
          : row,
      ),
    );
  }

  const draftPreview: Statement = {
    id: "draft",
    party_name: partyName || "Party / Agency",
    party_address: partyAddress || null,
    party_phone: partyPhone || null,
    party_email: null,
    party_gstin: partyGstin || null,
    division_name: divisionName || null,
    period_from: periodFrom,
    period_to: periodTo,
    reorder_multiplier: multiplier,
    items: items.filter((i) => i.item_description.trim().length > 0),
  };

  const activeView = selected ?? (statements.data && statements.data[0]) ?? draftPreview;

  function downloadCsv(st: Statement) {
    const mult = Number(st.reorder_multiplier || 1.5);
    const csvEscape = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const metaRows = [
      ["Company Name", resolvedCompanyName],
      ["Party / Agency", st.party_name],
      ["Address", st.party_address || ""],
      ["Phone", st.party_phone || ""],
      ["GSTIN", st.party_gstin || ""],
      ["Division", st.division_name || ""],
      ["Period", `${st.period_from} to ${st.period_to}`],
      [],
    ];
    const headers = [
      "ITEM DESCRIPTION", "PACK", "OPENING STOCK", "PURCHASES", "SALE RETURN", "REPL./OTHERS IN",
      "TOTAL STOCK", "SALES", "PURCHASE RETURN", "REPL./OTHERS OUT", "CLOSING STOCK", "RE-ORDER", "SCRAP", "RATE",
    ];
    const rows = st.items.map((it) => {
      const calc = computeRow(it, mult);
      return [
        it.item_description, it.pack_size || "", it.opening_stock, it.purchases, it.sale_return, it.repl_in,
        calc.total_stock, it.sales, it.purchase_return, it.repl_out, calc.closing_stock, calc.reorder_qty, it.scrap_qty, it.unit_rate,
      ];
    });
    const csv = [...metaRows, headers, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeCompany = resolvedCompanyName.replace(/[^a-zA-Z0-9]+/g, "_");
    const safeParty = st.party_name.replace(/[^a-zA-Z0-9]+/g, "_");
    a.download = `${safeCompany}-stock-statement-${safeParty}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const mult = Number(activeView.reorder_multiplier || 1.5);
  const totals = activeView.items.reduce(
    (acc, it) => {
      const rate = Number(it.unit_rate || 0);
      const calc = computeRow(it, mult);
      acc.open += Number(it.opening_stock || 0);
      acc.purch += Number(it.purchases || 0);
      acc.total += calc.total_stock;
      acc.sales += Number(it.sales || 0);
      acc.closing += calc.closing_stock;
      acc.reorder += calc.reorder_qty;
      acc.scrap += Number(it.scrap_qty || 0);
      acc.openVal += Number(it.opening_stock || 0) * rate;
      acc.purchVal += Number(it.purchases || 0) * rate;
      acc.totalVal += calc.total_stock * rate;
      acc.salesVal += Number(it.sales || 0) * rate;
      acc.closingVal += calc.closing_stock * rate;
      return acc;
    },
    { open: 0, purch: 0, total: 0, sales: 0, closing: 0, reorder: 0, scrap: 0, openVal: 0, purchVal: 0, totalVal: 0, salesVal: 0, closingVal: 0 },
  );

  const [viewMode, setViewMode] = useState<"inventory" | "statements">("inventory");
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [editingInv, setEditingInv] = useState<InventoryRow | null>(null);
  const [editOpening, setEditOpening] = useState("0");
  const [editPurchased, setEditPurchased] = useState("0");
  const [editCurrent, setEditCurrent] = useState("0");
  const [editReorder, setEditReorder] = useState("10");

  function startEditInventory(inv: InventoryRow) {
    setEditingInv(inv);
    setEditOpening(String(Number(inv.opening_stock || 0)));
    setEditPurchased(String(Number(inv.purchased_stock || 0)));
    setEditCurrent(String(Number(inv.current_stock || 0)));
    setEditReorder(String(Number(inv.reorder_level || 0)));
  }

  const updateInventory = useMutation({
    mutationFn: () =>
      api(`/inventory/${editingInv!.product_id}`, {
        method: "PATCH",
        body: JSON.stringify({
          opening_stock: Number(editOpening || 0),
          purchased_stock: Number(editPurchased || 0),
          current_stock: Number(editCurrent || 0),
          reorder_level: Number(editReorder || 0),
        }),
      }),
    onSuccess: () => {
      toast({ title: "Inventory updated", tone: "success" });
      setEditingInv(null);
      qc.invalidateQueries({ queryKey: ["company-inventory"] });
      qc.invalidateQueries({ queryKey: ["party-bill-statements"] });
    },
    onError: (e) => toast({ title: "Update failed", description: e instanceof Error ? e.message : "Could not update stock", tone: "error" }),
  });

  const inventoryQ = useQuery({
    queryKey: ["company-inventory", periodFrom, periodTo],
    queryFn: () =>
      api<InventoryRow[]>(pageUrl("/inventory", { date_from: periodFrom || undefined, date_to: periodTo || undefined })),
  });

  const adjustInventory = useMutation({
    mutationFn: ({ product_id, action, quantity }: { product_id: string; action: "stock_in" | "set_opening" | "set_reorder"; quantity: number }) =>
      api("/inventory/adjust", { method: "POST", body: JSON.stringify({ product_id, action, quantity }) }),
    onSuccess: (_, vars) => {
      toast({ title: "Inventory updated", tone: "success" });
      setStockDrafts((prev) => ({ ...prev, [vars.product_id]: "" }));
      qc.invalidateQueries({ queryKey: ["company-inventory"] });
      qc.invalidateQueries({ queryKey: ["party-bill-statements"] });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Could not update stock", tone: "error" }),
  });

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-xl font-semibold">Inventory &amp; Stock Statement</h1>
            <p className="text-sm text-muted-foreground">
              Company: <strong>{resolvedCompanyName}</strong> · Stock = Live Product Inventory (deducted by Orders, verified before Billing)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/orders">
              <Button size="sm" variant="secondary">2. View Orders <ArrowRight size={13} /></Button>
            </Link>
            <Link href="/party-billing">
              <Button size="sm" variant="primary">3. Go to Party Billing <ArrowRight size={13} /></Button>
            </Link>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Import CSV
            </Button>
            <Button variant="secondary" onClick={() => downloadCsv(activeView)}>
              <Download size={15} /> Export CSV
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer size={15} /> Print / Save PDF
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-900 print:hidden">
          <div className="flex flex-wrap items-center gap-2 font-medium">
            <span className="rounded bg-blue-600 px-2 py-0.5 text-white">1. Stock / Inventory</span>
            <span>→ Add product stock below</span>
            <ArrowRight size={13} />
            <span className="rounded bg-white px-2 py-0.5 border border-blue-200">2. Orders</span>
            <span>→ Orders deduct from stock</span>
            <ArrowRight size={13} />
            <span className="rounded bg-white px-2 py-0.5 border border-blue-200">3. Party Billing</span>
            <span>→ Auto-generates bill from orders</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={stockSearch}
              onChange={(e) => setStockSearch(e.target.value)}
              placeholder="Search product or retailer..."
              className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs text-slate-800"
            />
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("inventory")}
              className={`rounded-md px-3 py-1 text-xs font-semibold ${viewMode === "inventory" ? "bg-blue-600 text-white" : "text-slate-600"}`}
            >
              Company Inventory (Live)
            </button>
            <button
              type="button"
              onClick={() => setViewMode("statements")}
              className={`rounded-md px-3 py-1 text-xs font-semibold ${viewMode === "statements" ? "bg-blue-600 text-white" : "text-slate-600"}`}
            >
              Party Stock Statements
            </button>
          </div>
          </div>
        </div>

        {editingInv && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm print:hidden"
            onClick={() => setEditingInv(null)}
          >
            <Card
              className="w-full max-w-md border-brand-200 p-5 shadow-2xl dark:border-slate-300"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Edit Inventory — {editingInv.name}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">Update opening, stock in, available stock, and reorder level.</p>
                </div>
                <Button size="sm" variant="ghost" type="button" onClick={() => setEditingInv(null)} aria-label="Close">
                  <X size={16} />
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">
                  Opening Stock
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editOpening}
                    onChange={(e) => setEditOpening(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Stock In (Purchased)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editPurchased}
                    onChange={(e) => setEditPurchased(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Available Stock
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editCurrent}
                    onChange={(e) => setEditCurrent(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Reorder Level
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editReorder}
                    onChange={(e) => setEditReorder(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  />
                </label>
              </div>
              <div className="mt-4 flex items-center justify-end gap-2">
                <Button size="sm" variant="secondary" type="button" onClick={() => setEditingInv(null)}>
                  Cancel
                </Button>
                <Button size="sm" type="button" onClick={() => updateInventory.mutate()} disabled={updateInventory.isPending}>
                  {updateInventory.isPending ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </Card>
          </div>
        )}

        {viewMode === "inventory" && (
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Live Company Inventory ({(inventoryQ.data ?? []).length} Products)</h2>
                <p className="text-xs text-slate-500">Sales column is calculated automatically from non-cancelled Orders in {periodFrom} to {periodTo}.</p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label>From <input type="date" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} className="rounded border px-2 py-1" /></label>
                <label>To <input type="date" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} className="rounded border px-2 py-1" /></label>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b bg-slate-50 text-[11px] uppercase text-slate-600">
                    <th className="px-3 py-2 text-left">Product</th>
                    <th className="px-3 py-2 text-left">Pack</th>
                    <th className="px-3 py-2 text-right">Rate (Rs.)</th>
                    <th className="px-3 py-2 text-right">Opening</th>
                    <th className="px-3 py-2 text-right">Stock In</th>
                    <th className="px-3 py-2 text-right">Sold (Orders)</th>
                    <th className="px-3 py-2 text-right">Available Stock</th>
                    <th className="px-3 py-2 text-right">Value (Rs.)</th>
                    <th className="px-3 py-2 text-center">Status</th>
                    <th className="px-3 py-2 text-left print:hidden">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(inventoryQ.data ?? [])
                    .filter((inv) => {
                      const q = stockSearch.trim().toLowerCase();
                      if (!q) return true;
                      return inv.name.toLowerCase().includes(q) || (inv.sku ?? "").toLowerCase().includes(q);
                    })
                    .map((inv) => {
                    const draft = stockDrafts[inv.product_id] ?? "";
                    return (
                      <tr key={inv.product_id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-medium text-slate-900">{inv.name}</td>
                        <td className="px-3 py-2 text-slate-600">{inv.pack || "—"}</td>
                        <td className="px-3 py-2 text-right font-mono">{Number(inv.unit_rate).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-mono">{Number(inv.opening_stock).toFixed(0)}</td>
                        <td className="px-3 py-2 text-right font-mono">{Number(inv.purchased_stock).toFixed(0)}</td>
                        <td className="px-3 py-2 text-right font-mono text-blue-700">{Number(inv.sold_qty).toFixed(0)}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">{Number(inv.current_stock).toFixed(0)}</td>
                        <td className="px-3 py-2 text-right font-mono">{Number(inv.stock_value).toFixed(2)}</td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              inv.stock_status === "in_stock"
                                ? "bg-emerald-100 text-emerald-700"
                                : inv.stock_status === "low_stock"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-700"
                            }`}
                          >
                            {inv.stock_status === "in_stock" ? "In Stock" : inv.stock_status === "low_stock" ? "Low Stock" : "Out of Stock"}
                          </span>
                        </td>
                        <td className="px-3 py-2 print:hidden">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="1"
                              placeholder="Qty"
                              value={draft}
                              onChange={(e) => setStockDrafts((p) => ({ ...p, [inv.product_id]: e.target.value }))}
                              className="w-20 rounded border px-2 py-1 text-xs"
                            />
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={!draft || Number(draft) <= 0 || adjustInventory.isPending}
                              onClick={() => adjustInventory.mutate({ product_id: inv.product_id, action: "stock_in", quantity: Number(draft) })}
                            >
                              <PackagePlus size={13} /> + Stock In
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              type="button"
                              onClick={() => startEditInventory(inv)}
                            >
                              <Pencil size={13} /> Edit
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {(inventoryQ.data ?? []).length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-4 py-6 text-center text-slate-500">
                        No active products found. Add products under Masters first.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {viewMode === "statements" && (
          <div className="space-y-4">
        <Card className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Live Retailer Inventory &amp; Order Status {retailerId ? "(Filtered)" : "(All Retailers)"}
              </h2>
              <p className="text-xs text-slate-500">
                Shows each party&apos;s own closing stock (from Stock Ledger &amp; Statements), retailer orders, dues, and suggested re-order quantities across active retailers.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={retailerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setRetailerId(id);
                  const r = (retailers.data?.items ?? []).find((x) => x.id === id);
                  if (r) {
                    setPartyName(r.name);
                    setPartyAddress(r.address || "");
                    setPartyPhone(r.phone || "");
                  } else {
                    setPartyName("");
                    setPartyAddress("");
                    setPartyPhone("");
                  }
                }}
                className="rounded border px-2 py-1 text-xs"
              >
                <option value="">All Retailers ({(retailers.data?.items ?? []).length})</option>
                {(retailers.data?.items ?? []).map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-3">
            {retailersLive.isLoading && <p className="text-xs text-slate-500">Loading live retailer inventory status...</p>}
            {(retailersLive.data ?? [])
              .filter((ret) => {
                const q = stockSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  ret.retailer_name.toLowerCase().includes(q) ||
                  ret.items.some((it) => it.product_name.toLowerCase().includes(q))
                );
              })
              .slice(0, retailerId ? 50 : 20)
              .map((ret) => (
              <div key={ret.retailer_id} className="rounded-xl border border-slate-200 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{ret.retailer_name}</div>
                    <div className="text-xs text-slate-500">
                      {[ret.phone ? `Phone: ${ret.phone}` : "", ret.address || "", ret.last_order_date ? `Last Order: ${ret.last_order_date}` : "No orders yet"]
                        .filter(Boolean)
                        .join(" | ")}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="rounded-md bg-slate-100 px-2 py-1 font-medium">Orders: {ret.orders_count}</span>
                    <span className="rounded-md bg-blue-50 px-2 py-1 font-medium text-blue-700">Ordered Qty: {ret.total_ordered_qty}</span>
                    <span className="rounded-md bg-emerald-50 px-2 py-1 font-medium text-emerald-700">Order Value: Rs. {ret.total_ordered_value}</span>
                    {Number(ret.due_amount) > 0 && (
                      <span className="rounded-md bg-rose-50 px-2 py-1 font-medium text-rose-700">Due: Rs. {ret.due_amount}</span>
                    )}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-right text-xs">
                    <thead>
                      <tr className="border-b bg-slate-50/70 text-slate-600">
                        <th className="py-1.5 px-2 text-left">Product</th>
                        <th className="py-1.5 px-2 text-left">Pack</th>
                        <th className="py-1.5 px-2">Rate (Rs.)</th>
                        <th className="py-1.5 px-2">Party Stock</th>
                        <th className="py-1.5 px-2 text-center">Status</th>
                        <th className="py-1.5 px-2">Retailer Ordered</th>
                        <th className="py-1.5 px-2">Ordered Value</th>
                        <th className="py-1.5 px-2">Re-Order</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ret.items.map((item) => (
                        <tr key={item.product_id} className="border-b last:border-0">
                          <td className="py-1.5 px-2 text-left font-medium text-slate-900">{item.product_name}</td>
                          <td className="py-1.5 px-2 text-left text-slate-500">{item.pack || "-"}</td>
                          <td className="py-1.5 px-2">{item.unit_rate}</td>
                          <td className="py-1.5 px-2 font-semibold">{item.party_stock ?? item.company_current_stock}</td>
                          <td className="py-1.5 px-2 text-center">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                item.stock_status === "out_of_stock"
                                  ? "bg-rose-100 text-rose-700"
                                  : item.stock_status === "low_stock"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {item.stock_status === "out_of_stock" ? "Out of Stock" : item.stock_status === "low_stock" ? "Low Stock" : "In Stock"}
                            </span>
                          </td>
                          <td className="py-1.5 px-2">{item.ordered_qty}</td>
                          <td className="py-1.5 px-2">Rs. {item.ordered_value}</td>
                          <td className="py-1.5 px-2">{item.suggested_reorder_qty}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
            {!retailersLive.isLoading && (retailersLive.data ?? []).length === 0 && (
              <p className="text-xs text-slate-500">No active retailers found.</p>
            )}
          </div>
        </Card>
          </div>
        )}
      </div>
      <StockLedgerOcrPanel />
      <MasterImportDialog
        master="products"
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImportSuccess={(result: MasterImportResult) => {
          qc.invalidateQueries({ queryKey: ["company-inventory"] });
          qc.invalidateQueries({ queryKey: ["retailers-live-stock"] });
          toast({ title: "Stock / Products import complete", description: `${result.created ?? 0} created, ${result.updated ?? 0} updated`, tone: "success" });
        }}
      />
    </AppShell>
  );
}
