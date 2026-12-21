"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellRing } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import { me } from "@/lib/auth";
import type { Page } from "@/types/master";

type TargetRow = {
  id: string;
  user_id: string;
  user_name: string | null;
  product_id?: string | null;
  product_name: string | null;
  target_month: string;
  target_quantity: string | number;
  received_quantity: string | number;
  target_amount: string | number;
  achieved_amount: string | number;
  remarks: string | null;
};

type Option = { id: string; name: string };
type CurrentPrice = {
  id: string;
  product_id: string;
  mrp?: string | number | null;
  ptr?: string | number | null;
  pts?: string | number | null;
  retailer_price?: string | number | null;
};

function getCurrentIsoWeek(): string {
  const d = new Date();
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export default function MrTargetsPage() {
  const qc = useQueryClient();
  const [periodMode, setPeriodMode] = useState<"monthly" | "weekly">("monthly");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [weekValue, setWeekValue] = useState(getCurrentIsoWeek);
  const activePeriod = periodMode === "weekly" ? weekValue.replace("-", "") : month;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [userId, setUserId] = useState("");
  const [productId, setProductId] = useState("");
  const [targetQty, setTargetQty] = useState("0");
  const [targetAmt, setTargetAmt] = useState("0");
  const [remarks, setRemarks] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const authUser = useQuery({ queryKey: ["me"], queryFn: me });
  const isManagerOrAdmin = Boolean(authUser.data?.role && authUser.data.role !== "field_staff");

  const users = useQuery({
    queryKey: ["users-targets"],
    queryFn: () => api<Page<Option>>(pageUrl("/users", { size: 200 })),
    enabled: isManagerOrAdmin,
  });
  const products = useQuery({
    queryKey: ["products-targets"],
    queryFn: () => api<Page<Option>>(pageUrl("/products", { size: 200 })),
    enabled: isManagerOrAdmin,
  });
  const targets = useQuery({
    queryKey: ["mr-targets", activePeriod],
    queryFn: () => api<TargetRow[]>(`/mr-targets?month=${activePeriod}`),
  });
  const autoRemind = useQuery({
    queryKey: ["mr-targets-auto-remind"],
    queryFn: () => api<{ enabled: boolean; frequency: "daily" | "weekly" | "monthly"; last_run_at: string | null; last_sent_count: number }>("/mr-targets/auto-remind"),
    enabled: isManagerOrAdmin,
  });
  const [autoFreq, setAutoFreq] = useState<"daily" | "weekly" | "monthly">("weekly");
  useEffect(() => {
    if (autoRemind.data?.frequency) {
      setAutoFreq(autoRemind.data.frequency);
    }
  }, [autoRemind.data?.frequency]);
  const currentPrice = useQuery({
    queryKey: ["product-price-current", productId],
    queryFn: () => api<CurrentPrice | null>(`/product-prices/current?product_id=${productId}`),
    enabled: Boolean(productId),
  });

  const activeUnitPrice = Number(
    currentPrice.data?.pts ??
      currentPrice.data?.ptr ??
      currentPrice.data?.retailer_price ??
      currentPrice.data?.mrp ??
      0
  );

  useEffect(() => {
    if (!productId) return;
    if (activeUnitPrice > 0) {
      const qty = Number(targetQty || 0);
      setTargetAmt(qty > 0 ? (qty * activeUnitPrice).toFixed(2) : String(activeUnitPrice));
    } else if (currentPrice.isFetched) {
      setTargetAmt("0");
    }
  }, [productId, targetQty, activeUnitPrice, currentPrice.isFetched]);

  const resetForm = () => {
    setEditingId(null);
    setUserId("");
    setProductId("");
    setTargetQty("0");
    setTargetAmt("0");
    setRemarks("");
  };

  const saveTarget = useMutation({
    mutationFn: () =>
      editingId
        ? api(`/mr-targets/${editingId}`, {
            method: "PATCH",
            body: JSON.stringify({
              product_id: productId || null,
              target_quantity: Number(targetQty || 0),
              target_amount: Number(targetAmt || 0),
              remarks: remarks || null,
            }),
          })
        : api("/mr-targets", {
            method: "POST",
            body: JSON.stringify({
              user_id: userId,
              product_id: productId || null,
              target_month: activePeriod,
              target_quantity: Number(targetQty || 0),
              received_quantity: 0,
              target_amount: Number(targetAmt || 0),
              remarks: remarks || null,
            }),
          }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mr-targets", activePeriod] });
      toast({ title: editingId ? "MR Target updated" : "MR Target saved", tone: "success" });
      resetForm();
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const deleteTarget = useMutation({
    mutationFn: (id: string) => api(`/mr-targets/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mr-targets", activePeriod] });
      if (editingId) resetForm();
      toast({ title: "MR Target deleted", tone: "success" });
    },
    onError: (e) => toast({ title: "Delete failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const syncReceived = useMutation({
    mutationFn: () => api(`/mr-targets/sync-received?month=${activePeriod}`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mr-targets", activePeriod] });
      toast({ title: "Synced received quantities from orders", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const sendReminder = useMutation({
    mutationFn: (id: string) =>
      api<{ sent: boolean; recipient_name: string; message: string }>(`/mr-targets/${id}/remind`, { method: "POST" }),
    onSuccess: (res) => {
      toast({
        title: `Reminder sent to ${res.recipient_name}`,
        description: res.message,
        tone: "success",
      });
    },
    onError: (e) => toast({ title: "Reminder failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const saveAutoRemind = useMutation({
    mutationFn: (vars: { enabled: boolean; sendNow: boolean }) =>
      api<{ enabled: boolean; frequency: string; last_sent_count: number }>("/mr-targets/auto-remind", {
        method: "POST",
        body: JSON.stringify({
          month: activePeriod,
          enabled: vars.enabled,
          frequency: autoFreq,
          send_now: vars.sendNow,
        }),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["mr-targets-auto-remind"] });
      toast({
        title: res.enabled ? `Automatic reminders enabled (${res.frequency})` : "Automatic reminders turned off",
        description: res.enabled ? `Notified ${res.last_sent_count} incomplete target(s) for ${activePeriod}.` : undefined,
        tone: "success",
      });
    },
    onError: (e) => toast({ title: "Auto-reminder failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">{isManagerOrAdmin ? "MR Target : Receive Quantity" : "My Monthly Targets"}</h1>
            <p className="text-sm text-muted-foreground">
              {isManagerOrAdmin ? "Assign monthly MR targets and track received quantities." : "Track your assigned monthly targets and order achievements."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border bg-slate-100 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setPeriodMode("weekly")}
                className={`rounded-md px-2.5 py-1 ${periodMode === "weekly" ? "bg-white text-blue-600 shadow-sm" : "text-slate-600"}`}
              >
                Weekly
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode("monthly")}
                className={`rounded-md px-2.5 py-1 ${periodMode === "monthly" ? "bg-white text-blue-600 shadow-sm" : "text-slate-600"}`}
              >
                Monthly
              </button>
            </div>
            {periodMode === "monthly" ? (
              <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded border px-2 py-1 text-sm" />
            ) : (
              <input type="week" value={weekValue} onChange={(e) => setWeekValue(e.target.value)} className="rounded border px-2 py-1 text-sm" />
            )}
            {isManagerOrAdmin && (
              <Button variant="secondary" onClick={() => syncReceived.mutate()} disabled={syncReceived.isPending}>
                Sync Received Qty from Orders
              </Button>
            )}
          </div>
        </div>

        {isManagerOrAdmin && (
        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">MR / Employee
              <select value={userId} onChange={(e) => setUserId(e.target.value)} disabled={Boolean(editingId)} className="mt-1 w-full rounded border px-2 py-1 disabled:bg-slate-100">
                <option value="">Select Employee...</option>
                {(users.data?.items ?? []).map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">Product (Optional)
              <select value={productId} onChange={(e) => setProductId(e.target.value)} className="mt-1 w-full rounded border px-2 py-1">
                <option value="">All Products</option>
                {(products.data?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">Target Quantity<input type="number" value={targetQty} onChange={(e) => setTargetQty(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">Target Amount (Rs.)
              <input type="number" value={targetAmt} onChange={(e) => setTargetAmt(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" />
              {productId && (
                <span className="mt-1 block text-xs text-muted-foreground">
                  {currentPrice.isFetching
                    ? "Fetching product price..."
                    : activeUnitPrice > 0
                      ? `Auto-calculated @ Rs. ${activeUnitPrice.toFixed(2)}/unit (PTS: ${currentPrice.data?.pts ?? "-"} | PTR: ${currentPrice.data?.ptr ?? "-"} | MRP: ${currentPrice.data?.mrp ?? "-"})`
                      : "No active price set for this product in Product Prices."}
                </span>
              )}
            </label>
            <label className="text-sm sm:col-span-2">Remarks<input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Receive Qty & Achieved Amt are fetched automatically from MR orders" className="mt-1 w-full rounded border px-2 py-1" /></label>
            <div className="sm:col-span-3 flex items-center gap-2">
              <Button onClick={() => saveTarget.mutate()} disabled={!userId || saveTarget.isPending}>
                {editingId ? "Update Target" : "Add Target"}
              </Button>
              {editingId && (
                <Button variant="secondary" onClick={resetForm}>
                  Cancel
                </Button>
              )}
            </div>
          </div>
        </Card>
        )}

        {isManagerOrAdmin && (
        <Card className="p-4 border-indigo-100 bg-indigo-50/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 rounded-lg bg-indigo-100 p-2 text-indigo-700">
                <BellRing size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">Automatic Target Reminders</h2>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${autoRemind.data?.enabled ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
                    {autoRemind.data?.enabled ? `ON (${autoRemind.data.frequency})` : "OFF"}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Automatically remind MRs who have pending target quantity or amount left to complete for {activePeriod}.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={autoFreq}
                onChange={(e) => setAutoFreq(e.target.value as "daily" | "weekly" | "monthly")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
              <Button
                size="sm"
                onClick={() => saveAutoRemind.mutate({ enabled: true, sendNow: true })}
                disabled={saveAutoRemind.isPending}
              >
                <Bell size={14} className="mr-1" />
                {saveAutoRemind.isPending ? "Sending..." : autoRemind.data?.enabled ? "Send Now & Update" : "Enable & Send Auto Reminders"}
              </Button>
              {autoRemind.data?.enabled && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => saveAutoRemind.mutate({ enabled: false, sendNow: false })}
                  disabled={saveAutoRemind.isPending}
                >
                  Turn Off
                </Button>
              )}
            </div>
          </div>
        </Card>
        )}

        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search targets by MR, Product, or Remarks..."
              className="w-full max-w-sm rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-2 pr-3">MR</th>
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">Target Qty</th>
                  <th className="py-2 pr-3">Receive Qty (Orders)</th>
                  <th className="py-2 pr-3">Achievement %</th>
                  <th className="py-2 pr-3">Target Amt</th>
                  <th className="py-2 pr-3">Achieved Amt</th>
                  <th className="py-2 pr-3">Remaining</th>
                  {isManagerOrAdmin && <th className="py-2 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {(targets.data ?? [])
                  .filter((t) => {
                    const q = searchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      (t.user_name ?? "").toLowerCase().includes(q) ||
                      (t.product_name ?? "All Products").toLowerCase().includes(q) ||
                      (t.remarks ?? "").toLowerCase().includes(q)
                    );
                  })
                  .map((t) => {
                  const tq = Number(t.target_quantity || 0);
                  const rq = Number(t.received_quantity || 0);
                  const remQty = Math.max(0, tq - rq);
                  const remAmt = Math.max(0, Number(t.target_amount || 0) - Number(t.achieved_amount || 0));
                  const pct = tq > 0 ? ((rq / tq) * 100).toFixed(1) : "0.0";
                  return (
                    <tr key={t.id} className="border-b">
                      <td className="py-2 pr-3 font-medium">{t.user_name || "-"}</td>
                      <td className="py-2 pr-3">{t.product_name || "All Products"}</td>
                      <td className="py-2 pr-3">{t.target_quantity}</td>
                      <td className="py-2 pr-3">{t.received_quantity}</td>
                      <td className="py-2 pr-3">{pct}%</td>
                      <td className="py-2 pr-3">Rs. {t.target_amount}</td>
                      <td className="py-2 pr-3">Rs. {t.achieved_amount}</td>
                      <td className="py-2 pr-3 text-xs">
                        {remQty <= 0 && remAmt <= 0 ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">Completed</span>
                        ) : (
                          <span className="text-amber-700 font-medium">
                            {remQty > 0 ? `${remQty.toFixed(0)} qty` : ""}{remQty > 0 && remAmt > 0 ? " / " : ""}{remAmt > 0 ? `Rs. ${remAmt.toFixed(0)}` : ""}
                          </span>
                        )}
                      </td>
                      {isManagerOrAdmin && (
                        <td className="py-2 text-right space-x-2 whitespace-nowrap">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={sendReminder.isPending}
                            onClick={() => sendReminder.mutate(t.id)}
                          >
                            <Bell size={13} className="mr-1" />
                            Remind
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditingId(t.id);
                              setUserId(t.user_id);
                              setProductId(t.product_id || "");
                              setTargetQty(String(t.target_quantity ?? "0"));
                              setTargetAmt(String(t.target_amount ?? "0"));
                              setRemarks(t.remarks || "");
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={deleteTarget.isPending}
                            onClick={() => {
                              if (window.confirm(`Delete target for ${t.user_name || "MR"} (${t.product_name || "All Products"})?`)) {
                                deleteTarget.mutate(t.id);
                              }
                            }}
                          >
                            Delete
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {(targets.data ?? []).length === 0 && (
                  <tr><td colSpan={isManagerOrAdmin ? 9 : 8} className="py-6 text-center text-muted-foreground">No targets for {activePeriod}.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
