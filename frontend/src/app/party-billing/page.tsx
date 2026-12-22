"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Download, Eye, Pencil, Printer, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { me } from "@/lib/auth";

type BillLineItem = {
  product_id: string | null;
  item_description: string;
  pack_size: string | null;
  quantity: string | number;
  unit_rate: string | number;
  discount_amount: string | number;
  tax_amount: string | number;
  line_total: string | number;
  available_stock?: string | number | null;
  stock_status?: "in_stock" | "insufficient_stock" | "no_stock_record";
};

type BillStatement = {
  bill_id: string | null;
  bill_number: string;
  cycle: "7d" | "15d" | "monthly" | "all";
  period_from: string;
  period_to: string;
  retailer_id: string;
  retailer_name: string;
  retailer_address: string | null;
  retailer_phone: string | null;
  retailer_email: string | null;
  retailer_gstin: string | null;
  orders_count: number;
  order_references: string[];
  subtotal_amount: string | number;
  discount_amount: string | number;
  tax_amount: string | number;
  total_amount: string | number;
  paid_amount: string | number;
  balance_amount: string | number;
  status: string;
  stock_warnings?: string[];
  items: BillLineItem[];
  payment_history?: {
    paid_at: string;
    amount: string | number;
    notes?: string | null;
    recorded_by?: string | null;
  }[];
};

type CompanyInfo = {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  gst?: string | null;
  logo_url?: string | null;
  primary_color?: string | null;
};

const CYCLE_LABELS: Record<"7d" | "15d" | "monthly" | "all", string> = {
  "7d": "7 Days",
  "15d": "15 Days",
  monthly: "Monthly",
  all: "All Bills",
};

export default function PartyBillingPage() {
  const qc = useQueryClient();
  const [cycle, setCycle] = useState<"7d" | "15d" | "monthly" | "all">("monthly");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [anchorDate, setAnchorDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [selectedBill, setSelectedBill] = useState<BillStatement | null>(null);
  const [payingBillId, setPayingBillId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [editingBill, setEditingBill] = useState<BillStatement | null>(null);
  const [editBillNumber, setEditBillNumber] = useState("");
  const [editDiscount, setEditDiscount] = useState("0");
  const [editTax, setEditTax] = useState("0");
  const [editTotal, setEditTotal] = useState("0");
  const [editPaid, setEditPaid] = useState("0");
  const [editStatus, setEditStatus] = useState<"generated" | "partial" | "paid">("generated");
  const [editNotes, setEditNotes] = useState("");
  const [enforceStock, setEnforceStock] = useState(false);
  const [dueFilter, setDueFilter] = useState<"all" | "due" | "partial" | "paid">("all");
  const [billSearch, setBillSearch] = useState("");

  const authUser = useQuery({ queryKey: ["me"], queryFn: me });
  const isAdmin = authUser.data?.role === "admin" || authUser.data?.role === "super_admin";
  const company = useQuery({
    queryKey: ["company", authUser.data?.company_id],
    queryFn: () => api<CompanyInfo>(`/companies/${authUser.data!.company_id}`),
    enabled: Boolean(authUser.data?.company_id),
  });

  const queryParams =
    cycle === "all"
      ? `cycle=all&enforce_stock=${enforceStock}`
      : cycle === "monthly"
      ? `cycle=monthly&month=${month}&enforce_stock=${enforceStock}`
      : `cycle=${cycle}&anchor_date=${anchorDate}&enforce_stock=${enforceStock}`;

  const statements = useQuery({
    queryKey: ["party-bill-statements", cycle, month, anchorDate, enforceStock],
    queryFn: () => api<BillStatement[]>(`/party-bills/statement?${queryParams}`),
    retry: false,
  });

  const recordPayment = useMutation({
    mutationFn: ({ id, amount }: { id: string; amount: number }) =>
      api(`/party-bills/${id}/payment`, { method: "POST", body: JSON.stringify({ amount }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["party-bill-statements"] });
      setPayingBillId(null);
      setPayAmount("");
      toast({ title: "Payment recorded", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  function startEditBill(b: BillStatement) {
    setPayingBillId(null);
    setEditingBill(b);
    setEditBillNumber(b.bill_number);
    setEditDiscount(String(Number(b.discount_amount || 0)));
    setEditTax(String(Number(b.tax_amount || 0)));
    setEditTotal(String(Number(b.total_amount || 0)));
    setEditPaid(String(Number(b.paid_amount || 0)));
    const st = b.status === "paid" || b.status === "partial" ? b.status : "generated";
    setEditStatus(st);
    setEditNotes("");
  }

  const updateBill = useMutation({
    mutationFn: () =>
      api(`/party-bills/${editingBill!.bill_id}`, {
        method: "PATCH",
        body: JSON.stringify({
          bill_number: editBillNumber.trim() || undefined,
          discount_amount: Number(editDiscount || 0),
          tax_amount: Number(editTax || 0),
          total_amount: Number(editTotal || 0),
          paid_amount: Number(editPaid || 0),
          status: editStatus,
          notes: editNotes.trim() || undefined,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["party-bill-statements"] });
      setEditingBill(null);
      setSelectedBill(null);
      toast({ title: "Party bill updated", tone: "success" });
    },
    onError: (e) => toast({ title: "Update failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const filteredBills = (statements.data ?? []).filter((b) => {
    const q = billSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      b.bill_number.toLowerCase().includes(q) ||
      b.retailer_name.toLowerCase().includes(q) ||
      b.order_references.some((o) => o.toLowerCase().includes(q)) ||
      b.status.toLowerCase().includes(q)
    );
  });
  const activeBill = selectedBill ?? filteredBills[0] ?? null;
  const comp = company.data;

  function downloadCsv(bill: BillStatement) {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const meta = [
      ["Company Name", comp?.name || "Company"],
      ["Bill Number", bill.bill_number],
      ["Billing Cycle", CYCLE_LABELS[bill.cycle] || bill.cycle],
      ["Period", `${bill.period_from} to ${bill.period_to}`],
      ["Party / Retailer", bill.retailer_name],
      ["Address", bill.retailer_address || ""],
      ["Phone", bill.retailer_phone || ""],
      ["GSTIN", bill.retailer_gstin || ""],
      [],
    ];
    const headers = ["ITEM DESCRIPTION", "PACK", "QTY", "RATE", "DISCOUNT", "TAX", "LINE TOTAL"];
    const rows = bill.items.map((it) => [
      it.item_description,
      it.pack_size || "",
      it.quantity,
      it.unit_rate,
      it.discount_amount,
      it.tax_amount,
      it.line_total,
    ]);
    const footer = [
      [],
      ["Subtotal", "", "", "", "", "", bill.subtotal_amount],
      ["Discount", "", "", "", "", "", bill.discount_amount],
      ["Tax", "", "", "", "", "", bill.tax_amount],
      ["Grand Total", "", "", "", "", "", bill.total_amount],
      ["Paid", "", "", "", "", "", bill.paid_amount],
      ["Balance Due", "", "", "", "", "", bill.balance_amount],
      [],
      ...(bill.payment_history && bill.payment_history.length > 0
        ? [
            ["PAYMENT HISTORY", "DATE & TIME", "AMOUNT (RS.)", "RECORDED BY", "NOTES"],
            ...bill.payment_history.map((ph) => [
              "Payment",
              new Date(ph.paid_at).toLocaleString("en-GB"),
              ph.amount,
              ph.recorded_by || "-",
              ph.notes || "-",
            ]),
          ]
        : []),
    ];
    const csv = [...meta, headers, ...rows, ...footer].map((r) => r.map(esc).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(comp?.name || "Company").replace(/\s+/g, "_")}-${bill.bill_number}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Party Billing (7 Days / 15 Days / Monthly)</h1>
            <p className="text-sm text-slate-500">Automatically generates party bills with itemized statement and company logo.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
              {(["7d", "15d", "monthly", "all"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCycle(c);
                    setSelectedBill(null);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    cycle === c ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {CYCLE_LABELS[c]}
                </button>
              ))}
            </div>
            {cycle === "monthly" ? (
              <input type="month" value={month} onChange={(e) => { setMonth(e.target.value); setSelectedBill(null); }} className="w-40 rounded border px-2 py-1 text-sm" />
            ) : cycle === "all" ? null : (
              <input type="date" value={anchorDate} onChange={(e) => { setAnchorDate(e.target.value); setSelectedBill(null); }} className="w-40 rounded border px-2 py-1 text-sm" />
            )}
            <select
              value={dueFilter}
              onChange={(e) => setDueFilter(e.target.value as "all" | "due" | "partial" | "paid")}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Payment Status</option>
              <option value="due">Due / Unpaid</option>
              <option value="partial">Partially Paid</option>
              <option value="paid">Fully Paid</option>
            </select>
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={enforceStock}
                onChange={(e) => setEnforceStock(e.target.checked)}
              />
              Enforce Stock Check
            </label>
            <Button variant="secondary" onClick={() => statements.refetch()}>
              Refresh Bills
            </Button>
          </div>
        </div>

        {statements.isError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 print:hidden">
            <strong>Stock Validation Blocked Billing:</strong>{" "}
            {statements.error instanceof Error ? statements.error.message : "Insufficient or missing stock in party stock statement."}
          </div>
        )}

        {isAdmin && editingBill && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm print:hidden"
            onClick={() => setEditingBill(null)}
          >
            <Card
              className="w-full max-w-xl border-brand-200 p-5 shadow-2xl dark:border-slate-300"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Edit Party Bill — {editingBill.retailer_name}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Live Balance Due:{" "}
                    <span className="font-semibold text-rose-700">
                      Rs. {Math.max(0, Number(editTotal || 0) - Number(editPaid || 0)).toFixed(2)}
                    </span>
                  </p>
                </div>
                <Button size="sm" variant="ghost" type="button" onClick={() => setEditingBill(null)} aria-label="Close">
                  <X size={16} />
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  Bill Number
                  <input
                    value={editBillNumber}
                    onChange={(e) => setEditBillNumber(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Discount (Rs.)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editDiscount}
                    onChange={(e) => setEditDiscount(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Tax (Rs.)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editTax}
                    onChange={(e) => setEditTax(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Total Amount (Rs.)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editTotal}
                    onChange={(e) => setEditTotal(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Paid Amount (Rs.)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editPaid}
                    onChange={(e) => setEditPaid(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  Status
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as "generated" | "partial" | "paid")}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  >
                    <option value="generated">Generated / Due</option>
                    <option value="partial">Partial Due</option>
                    <option value="paid">Paid</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  Notes (Optional)
                  <input
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Reason for adjustment or correction..."
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 dark:border-slate-300 dark:bg-slate-50"
                  />
                </label>
              </div>
              <div className="mt-4 flex items-center justify-end gap-2">
                <Button size="sm" variant="secondary" type="button" onClick={() => setEditingBill(null)}>
                  Cancel
                </Button>
                <Button size="sm" type="button" onClick={() => updateBill.mutate()} disabled={updateBill.isPending}>
                  {updateBill.isPending ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </Card>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-900 print:hidden">
          <div className="flex flex-wrap items-center gap-2 font-medium">
            <Link href="/stock-statement" className="rounded bg-white px-2 py-0.5 border border-blue-200 hover:bg-blue-100">
              1. Stock / Inventory
            </Link>
            <ArrowRight size={13} />
            <Link href="/orders" className="rounded bg-white px-2 py-0.5 border border-blue-200 hover:bg-blue-100">
              2. Orders
            </Link>
            <ArrowRight size={13} />
            <span className="rounded bg-blue-600 px-2 py-0.5 text-white">3. Party Billing (Auto-Generated)</span>
          </div>
          <Link href="/stock-statement" className="font-semibold text-blue-700 hover:underline">
            Manage Inventory Stock →
          </Link>
        </div>

        {/* Billing Summary Strip */}
        <div className="grid gap-3 sm:grid-cols-4 print:hidden">
          <Card className="p-3.5">
            <div className="text-[11px] font-bold uppercase text-slate-500">Party Bills</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{(statements.data ?? []).length}</div>
          </Card>
          <Card className="p-3.5">
            <div className="text-[11px] font-bold uppercase text-slate-500">Total Billed</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              Rs. {(statements.data ?? []).reduce((s, b) => s + Number(b.total_amount || 0), 0).toFixed(2)}
            </div>
          </Card>
          <Card className="p-3.5">
            <div className="text-[11px] font-bold uppercase text-slate-500">Total Paid</div>
            <div className="mt-1 text-xl font-bold text-emerald-600">
              Rs. {(statements.data ?? []).reduce((s, b) => s + Number(b.paid_amount || 0), 0).toFixed(2)}
            </div>
          </Card>
          <Card className="p-3.5">
            <div className="text-[11px] font-bold uppercase text-slate-500">Balance Due</div>
            <div className="mt-1 text-xl font-bold text-rose-600">
              Rs. {(statements.data ?? []).reduce((s, b) => s + Number(b.balance_amount || 0), 0).toFixed(2)}
            </div>
          </Card>
        </div>

        <Card className="p-4 print:hidden">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <input
              type="search"
              value={billSearch}
              onChange={(e) => setBillSearch(e.target.value)}
              placeholder="Search bills by Bill No, Party / Retailer, Order Ref, or Status..."
              className="w-full max-w-md rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-2 pr-3">Bill No</th>
                  <th className="py-2 pr-3">Cycle</th>
                  <th className="py-2 pr-3">Party / Retailer</th>
                  <th className="py-2 pr-3">Orders</th>
                  <th className="py-2 pr-3">Total (Rs.)</th>
                  <th className="py-2 pr-3">Paid (Rs.)</th>
                  <th className="py-2 pr-3">Balance (Rs.)</th>
                  <th className="py-2 pr-3">Stock Check</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredBills
                  .filter((b) => {
                    const bal = Number(b.balance_amount || 0);
                    const paid = Number(b.paid_amount || 0);
                    if (dueFilter === "due") return bal > 0;
                    if (dueFilter === "partial") return paid > 0 && bal > 0;
                    if (dueFilter === "paid") return bal <= 0;
                    return true;
                  })
                  .map((b) => (
                  <tr key={`${b.retailer_id}-${b.bill_number}`} className="border-b">
                    <td className="py-2 pr-3 font-mono text-xs">{b.bill_number}</td>
                    <td className="py-2 pr-3 text-xs">{CYCLE_LABELS[b.cycle]}</td>
                    <td className="py-2 pr-3 font-medium">{b.retailer_name}</td>
                    <td className="py-2 pr-3">{b.orders_count}</td>
                    <td className="py-2 pr-3">Rs. {Number(b.total_amount).toFixed(2)}</td>
                    <td className="py-2 pr-3">Rs. {Number(b.paid_amount).toFixed(2)}</td>
                    <td className="py-2 pr-3 font-semibold text-rose-700">Rs. {Number(b.balance_amount).toFixed(2)}</td>
                    <td className="py-2 pr-3">
                      {(b.stock_warnings?.length ?? 0) === 0 ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Matched
                        </span>
                      ) : (
                        <span
                          title={b.stock_warnings?.join("\n")}
                          className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                        >
                          {b.stock_warnings!.length} Warning(s)
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {Number(b.balance_amount) <= 0 ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Paid</span>
                      ) : Number(b.paid_amount) > 0 ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Partial Due</span>
                      ) : (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Due</span>
                      )}
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setSelectedBill(b)}>
                          <Eye size={13} /> View Bill
                        </Button>
                        {isAdmin && b.bill_id && (
                          <Button size="sm" variant="secondary" type="button" onClick={() => startEditBill(b)}>
                            <Pencil size={13} /> Edit
                          </Button>
                        )}
                        {b.bill_id && Number(b.balance_amount) > 0 && (
                          payingBillId === b.bill_id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                placeholder="Amt"
                                value={payAmount}
                                onChange={(e) => setPayAmount(e.target.value)}
                                className="h-8 w-24 rounded border px-2 text-xs"
                              />
                              <Button size="sm" onClick={() => recordPayment.mutate({ id: b.bill_id!, amount: Number(payAmount) })} disabled={!payAmount}>
                                Save
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setPayingBillId(null)}>Cancel</Button>
                            </div>
                          ) : (
                            <Button size="sm" variant="primary" onClick={() => { setPayingBillId(b.bill_id!); setPayAmount(String(b.balance_amount)); }}>
                              Record Payment
                            </Button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {(statements.data ?? []).length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-6 text-center text-slate-500">
                      No orders found for {cycle === "monthly" ? month : `period ending ${anchorDate}`}. Pick another date/month or create orders from Retailer Visits.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {activeBill && (
          <Card className="p-6 font-mono text-xs print:border-0 print:p-0 print:shadow-none">
            {(activeBill.stock_warnings?.length ?? 0) > 0 && (
              <div className="mb-3 rounded border border-amber-200 bg-amber-50 p-2.5 font-sans text-xs text-amber-900 print:hidden">
                <strong>Stock Statement Mismatch:</strong>
                <ul className="mt-1 list-disc pl-4">
                  {activeBill.stock_warnings!.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 font-sans print:hidden">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-slate-800">Printable Bill Statement Preview</span>
                {!comp?.logo_url && (
                  <Link href="/admin/company" className="text-xs font-medium text-blue-600 hover:underline">
                    Upload Company Logo in Settings →
                  </Link>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {activeBill.bill_id && Number(activeBill.balance_amount) > 0 && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setPayingBillId(activeBill.bill_id!);
                      setPayAmount(String(activeBill.balance_amount));
                    }}
                  >
                    Record Payment (Due Rs. {Number(activeBill.balance_amount).toFixed(2)})
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => downloadCsv(activeBill)}>
                  <Download size={14} /> Download CSV
                </Button>
                <Button size="sm" variant="secondary" onClick={() => window.print()}>
                  <Printer size={14} /> Print / Save PDF
                </Button>
              </div>
            </div>

            <div className="border-b-2 border-dashed border-slate-400 pb-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  {comp?.logo_url ? (
                    <img src={comp.logo_url} alt={comp.name} className="h-14 w-14 rounded border border-slate-200 bg-white object-contain p-1" />
                  ) : (
                    <div
                      className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border border-slate-300 text-lg font-black text-white print:border-slate-800 print:text-slate-900"
                      style={{ backgroundColor: comp?.primary_color || "#2563EB" }}
                    >
                      {(comp?.name || "RC")
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((w) => w[0])
                        .join("")
                        .toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="text-base font-bold uppercase text-slate-900">{comp?.name || "RCPA Company"}</div>
                    {comp?.address && <div className="text-[11px] text-slate-600">{comp.address}</div>}
                    {(comp?.phone || comp?.email || comp?.gst) && (
                      <div className="text-[11px] text-slate-600">
                        {[comp.phone ? `Phone: ${comp.phone}` : "", comp.email ? `E-Mail: ${comp.email}` : "", comp.gst ? `GSTIN: ${comp.gst}` : ""]
                          .filter(Boolean)
                          .join("  |  ")}
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold uppercase text-slate-900">PARTY BILLING STATEMENT</div>
                  <div>Bill No: <strong>{activeBill.bill_number}</strong></div>
                  <div>Cycle: <strong>{CYCLE_LABELS[activeBill.cycle]}</strong></div>
                  <div>Period: {activeBill.period_from} to {activeBill.period_to}</div>
                </div>
              </div>

              <div className="mt-4 border-t border-dashed border-slate-300 pt-3">
                <div className="font-bold uppercase text-slate-900">BILL TO: {activeBill.retailer_name}</div>
                <div className="text-[11px] text-slate-600">
                  {[
                    activeBill.retailer_address,
                    activeBill.retailer_phone ? `Phone: ${activeBill.retailer_phone}` : "",
                    activeBill.retailer_email ? `E-Mail: ${activeBill.retailer_email}` : "",
                    activeBill.retailer_gstin ? `GSTIN: ${activeBill.retailer_gstin}` : "",
                  ]
                    .filter(Boolean)
                    .join("  |  ") || "Party details on file"}
                </div>
                <div className="mt-1 text-[11px] text-slate-600">
                  Orders ({activeBill.orders_count}): {activeBill.order_references.join(", ")}
                </div>
              </div>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-right">
                <thead>
                  <tr className="border-b border-dashed border-slate-400">
                    <th className="py-2 pr-3 text-left">ITEM DESCRIPTION</th>
                    <th className="py-2 pr-3 text-left">PACK</th>
                    <th className="py-2 pr-3">STOCK</th>
                    <th className="py-2 pr-3">QTY</th>
                    <th className="py-2 pr-3">RATE</th>
                    <th className="py-2 pr-3">DISCOUNT</th>
                    <th className="py-2 pr-3">TAX</th>
                    <th className="py-2">AMOUNT (Rs.)</th>
                  </tr>
                </thead>
                <tbody>
                  {activeBill.items.map((it, idx) => (
                    <tr key={`${it.item_description}-${idx}`} className="border-b border-slate-100">
                      <td className="py-1.5 pr-3 text-left font-medium">{it.item_description}</td>
                      <td className="py-1.5 pr-3 text-left">{it.pack_size || "-"}</td>
                      <td className="py-1.5 pr-3">
                        {it.stock_status === "in_stock" ? (
                          <span className="text-emerald-700">{Number(it.available_stock ?? 0).toFixed(0)} OK</span>
                        ) : it.stock_status === "insufficient_stock" ? (
                          <span className="text-rose-600">{Number(it.available_stock ?? 0).toFixed(0)} LOW</span>
                        ) : (
                          <span className="text-amber-700">NO STK</span>
                        )}
                      </td>
                      <td className="py-1.5 pr-3">{Number(it.quantity).toFixed(2)}</td>
                      <td className="py-1.5 pr-3">{Number(it.unit_rate).toFixed(2)}</td>
                      <td className="py-1.5 pr-3">{Number(it.discount_amount).toFixed(2)}</td>
                      <td className="py-1.5 pr-3">{Number(it.tax_amount).toFixed(2)}</td>
                      <td className="py-1.5 font-medium">{Number(it.line_total).toFixed(2)}</td>
                    </tr>
                  ))}
                  {activeBill.items.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-3 text-center text-slate-500">Order-level summary bill (no itemized lines).</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex justify-end border-t-2 border-dashed border-slate-400 pt-3">
              <div className="w-64 space-y-1 text-right">
                <div className="flex justify-between"><span>Subtotal:</span><span>Rs. {Number(activeBill.subtotal_amount).toFixed(2)}</span></div>
                <div className="flex justify-between"><span>Discount:</span><span>Rs. {Number(activeBill.discount_amount).toFixed(2)}</span></div>
                <div className="flex justify-between"><span>Tax:</span><span>Rs. {Number(activeBill.tax_amount).toFixed(2)}</span></div>
                <div className="flex justify-between border-t border-dashed border-slate-400 pt-1 text-sm font-bold">
                  <span>Grand Total:</span><span>Rs. {Number(activeBill.total_amount).toFixed(2)}</span>
                </div>
                <div className="flex justify-between"><span>Paid:</span><span>Rs. {Number(activeBill.paid_amount).toFixed(2)}</span></div>
                <div className="flex justify-between font-bold"><span>Balance Due:</span><span>Rs. {Number(activeBill.balance_amount).toFixed(2)}</span></div>
              </div>
            </div>

            <div className="mt-4 border-t border-dashed border-slate-300 pt-3">
              <div className="mb-1.5 text-[11px] font-bold uppercase text-slate-600">
                Payment History ({activeBill.payment_history?.length ?? 0})
              </div>
              {!activeBill.payment_history || activeBill.payment_history.length === 0 ? (
                <div className="text-xs text-slate-500">No payments recorded for this bill yet.</div>
              ) : (
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-300 text-slate-600">
                      <th className="py-1 pr-3">Date &amp; Time</th>
                      <th className="py-1 pr-3">Recorded By</th>
                      <th className="py-1 pr-3">Notes</th>
                      <th className="py-1 text-right">Amount (Rs.)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeBill.payment_history.map((ph, idx) => (
                      <tr key={idx} className="border-b border-slate-200 last:border-0">
                        <td className="py-1 pr-3">{new Date(ph.paid_at).toLocaleString("en-GB")}</td>
                        <td className="py-1 pr-3">{ph.recorded_by || "-"}</td>
                        <td className="py-1 pr-3">{ph.notes || "-"}</td>
                        <td className="py-1 text-right font-semibold">Rs. {Number(ph.amount).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
