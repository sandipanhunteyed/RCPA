"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Search, ShoppingCart } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/PageHeader";
import { SummaryCards, type SummaryCardItem } from "@/components/shared/SummaryCards";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { PageHelp } from "@/components/shared/PageHelp";
import { OrderStatusBadge } from "@/components/orders/OrderStatusBadge";
import { fetchOrders } from "@/lib/orderApi";
import { useProducts, useRetailers, useTerritories } from "@/lib/visitMasterOptions";
import type { OrderStatus } from "@/types/order";

const STATUS_OPTIONS: { value: OrderStatus | ""; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "dispatched", label: "Dispatched" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB");
}

function formatAmount(value: string | number | null) {
  if (value === null || value === undefined) return "-";
  return `Rs ${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export default function OrdersPage() {
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [territoryId, setTerritoryId] = useState("");
  const [retailerId, setRetailerId] = useState("");
  const [productId, setProductId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");

  // Used only to populate the filter dropdowns below -- row display names come straight from
  // the orders API response (order.retailer_name / territory_name), not from these lists.
  const territories = useTerritories();
  const retailers = useRetailers();
  const products = useProducts();

  const orders = useQuery({
    queryKey: ["orders", status, territoryId, retailerId, productId, dateFrom, dateTo, search],
    queryFn: () =>
      fetchOrders({
        status: status || undefined,
        territory_id: territoryId || undefined,
        retailer_id: retailerId || undefined,
        product_id: productId || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        search: search || undefined,
        size: 100,
      }),
  });
  const pendingCount = useQuery({ queryKey: ["orders", "count", "pending"], queryFn: () => fetchOrders({ status: "pending", size: 1 }) });
  const confirmedCount = useQuery({ queryKey: ["orders", "count", "confirmed"], queryFn: () => fetchOrders({ status: "confirmed", size: 1 }) });
  const dispatchedCount = useQuery({ queryKey: ["orders", "count", "dispatched"], queryFn: () => fetchOrders({ status: "dispatched", size: 1 }) });
  const deliveredCount = useQuery({ queryKey: ["orders", "count", "delivered"], queryFn: () => fetchOrders({ status: "delivered", size: 1 }) });

  const summaryItems: SummaryCardItem[] = [
    { key: "pending", label: "Pending", value: pendingCount.data?.total ?? 0 },
    { key: "confirmed", label: "Confirmed", value: confirmedCount.data?.total ?? 0 },
    { key: "dispatched", label: "Dispatched", value: dispatchedCount.data?.total ?? 0 },
    { key: "delivered", label: "Delivered", value: deliveredCount.data?.total ?? 0, tone: "success" },
  ];

  return (
    <AppShell>
      <div className="space-y-5">
        <PageHeader
          title="Orders"
          description="Retailer orders collected during visits, ready for confirmation and dispatch."
          meta={
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700 dark:bg-brand-950/50 dark:text-brand-200">
              <ShoppingCart size={14} /> Operations
            </div>
          }
        />

        <PageHelp
          purpose="Every order an MR collects while logging a retailer order quantity during a visit lands here automatically -- nothing to create manually."
          workflow={["Filter by status, territory or retailer", "Open an order to review its line items", "Move it through Confirmed -> Dispatched -> Delivered, or cancel it"]}
          nextStep="For sales totals by retailer or MR, see Reports -> Retail Visit Reports / User & Productivity Reports."
        />

        <SummaryCards items={summaryItems} />

        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-6">
            <label className="relative block text-sm">
              <span className="text-xs text-slate-500">Search</span>
              <span className="relative mt-1 block">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 text-slate-400" size={14} />
                <input className="pl-8" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Order ref, retailer, or product" />
              </span>
            </label>
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Product</span>
              <select value={productId} onChange={(event) => setProductId(event.target.value)}>
                <option value="">All products</option>
                {(products.data ?? []).map((product) => (
                  <option key={product.id} value={product.id}>{String(product.name)}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Status</span>
              <select value={status} onChange={(event) => setStatus(event.target.value as OrderStatus | "")}>
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Territory</span>
              <select value={territoryId} onChange={(event) => setTerritoryId(event.target.value)}>
                <option value="">All territories</option>
                {(territories.data ?? []).map((territory) => (
                  <option key={territory.id} value={territory.id}>{String(territory.area ?? territory.name)}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Retailer</span>
              <select value={retailerId} onChange={(event) => setRetailerId(event.target.value)}>
                <option value="">All retailers</option>
                {(retailers.data ?? []).map((retailer) => (
                  <option key={retailer.id} value={retailer.id}>{String(retailer.name)}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm">
                <span className="text-xs text-slate-500">From</span>
                <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
              </label>
              <label className="block text-sm">
                <span className="text-xs text-slate-500">To</span>
                <input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
              </label>
            </div>
          </div>
          {(status || territoryId || retailerId || productId || dateFrom || dateTo || search) && (
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setStatus("");
                  setTerritoryId("");
                  setRetailerId("");
                  setProductId("");
                  setDateFrom("");
                  setDateTo("");
                  setSearch("");
                }}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Clear all filters
              </button>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          {orders.isLoading ? (
            <div className="p-6"><LoadingState rows={5} /></div>
          ) : orders.isError ? (
            <div className="p-6"><ErrorState description="Could not load orders right now." onRetry={() => orders.refetch()} /></div>
          ) : !orders.data?.items.length ? (
            <div className="p-6">
              <EmptyState icon={ShoppingCart} title="No orders yet" description="An order appears here automatically once an MR records a retailer order quantity and submits the visit." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm dark:bg-surface">
                  <tr>
                    <th className="p-4">Order</th>
                    <th className="p-4">Retailer</th>
                    <th className="p-4">Territory</th>
                    <th className="p-4">Date</th>
                    <th className="p-4">Amount</th>
                    <th className="p-4">Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.data.items.map((order) => (
                    <tr key={order.id} className="border-t border-slate-100 hover:bg-brand-50/40">
                      <td className="p-4 font-bold text-slate-900">{order.order_reference}</td>
                      <td className="p-4 text-slate-600">{order.retailer_name ?? "Unknown"}</td>
                      <td className="p-4 text-slate-600">{order.territory_name ?? "-"}</td>
                      <td className="p-4 text-slate-600">{formatDate(order.order_date)}</td>
                      <td className="p-4 text-slate-600">{formatAmount(order.total_amount)}</td>
                      <td className="p-4"><OrderStatusBadge status={order.status} /></td>
                      <td className="p-4 text-right">
                        <div className="inline-flex items-center gap-3">
                          {(order.status === "confirmed" || order.status === "dispatched" || order.status === "delivered") && (
                            <Link href="/party-billing" className="text-xs font-semibold text-emerald-700 hover:underline">
                              Bill →
                            </Link>
                          )}
                          <Link href={`/orders/${order.id}`} className="inline-flex items-center gap-1 text-sm font-bold text-brand-700">
                            Open <ArrowRight size={14} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
