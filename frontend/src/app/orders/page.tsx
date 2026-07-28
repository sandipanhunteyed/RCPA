"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Search, ShoppingCart } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { PageHelp } from "@/components/shared/PageHelp";
import { OrderStatusBadge } from "@/components/orders/OrderStatusBadge";
import { fetchOrders } from "@/lib/orderApi";
import { useRetailers, useTerritories } from "@/lib/visitMasterOptions";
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

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-black text-brand-900">{value}</p>
    </Card>
  );
}

export default function OrdersPage() {
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [territoryId, setTerritoryId] = useState("");
  const [retailerId, setRetailerId] = useState("");
  const [search, setSearch] = useState("");

  const territories = useTerritories();
  const retailers = useRetailers();
  const retailerNameById = new Map((retailers.data ?? []).map((retailer) => [retailer.id, String(retailer.name)]));
  const territoryNameById = new Map((territories.data ?? []).map((territory) => [territory.id, String(territory.area ?? territory.name)]));

  const orders = useQuery({
    queryKey: ["orders", status, territoryId, retailerId, search],
    queryFn: () => fetchOrders({ status: status || undefined, territory_id: territoryId || undefined, retailer_id: retailerId || undefined, search: search || undefined, size: 100 }),
  });
  const pendingCount = useQuery({ queryKey: ["orders", "count", "pending"], queryFn: () => fetchOrders({ status: "pending", size: 1 }) });
  const confirmedCount = useQuery({ queryKey: ["orders", "count", "confirmed"], queryFn: () => fetchOrders({ status: "confirmed", size: 1 }) });
  const dispatchedCount = useQuery({ queryKey: ["orders", "count", "dispatched"], queryFn: () => fetchOrders({ status: "dispatched", size: 1 }) });
  const deliveredCount = useQuery({ queryKey: ["orders", "count", "delivered"], queryFn: () => fetchOrders({ status: "delivered", size: 1 }) });

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700">
            <ShoppingCart size={14} /> Operations
          </div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Orders</h2>
          <p className="text-sm text-slate-500">Retailer orders collected during visits, ready for confirmation and dispatch.</p>
        </div>

        <PageHelp
          purpose="Every order an MR collects while logging a retailer order quantity during a visit lands here automatically -- nothing to create manually."
          workflow={["Filter by status, territory or retailer", "Open an order to review its line items", "Move it through Confirmed -> Dispatched -> Delivered, or cancel it"]}
          nextStep="For sales totals by retailer or MR, see Reports -> Retail Visit Reports / User & Productivity Reports."
        />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Pending" value={pendingCount.data?.total ?? 0} />
          <StatCard label="Confirmed" value={confirmedCount.data?.total ?? 0} />
          <StatCard label="Dispatched" value={dispatchedCount.data?.total ?? 0} />
          <StatCard label="Delivered" value={deliveredCount.data?.total ?? 0} />
        </div>

        <Card className="p-4">
          <div className="grid gap-3 md:grid-cols-4">
            <label className="relative block text-sm">
              <span className="text-xs text-slate-500">Search</span>
              <span className="relative mt-1 block">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 text-slate-400" size={14} />
                <input className="pl-8" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Order reference or retailer" />
              </span>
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
          </div>
        </Card>

        <Card className="overflow-hidden">
          {orders.isLoading ? (
            <div className="p-6 text-sm text-slate-500">Loading orders...</div>
          ) : orders.isError ? (
            <div className="p-6 text-sm text-rose-600">Could not load orders right now.</div>
          ) : !orders.data?.items.length ? (
            <div className="p-8 text-center">
              <p className="font-bold text-slate-700">No orders yet.</p>
              <p className="mt-1 text-sm text-slate-500">An order appears here automatically once an MR records a retailer order quantity and submits the visit.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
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
                      <td className="p-4 text-slate-600">{retailerNameById.get(order.retailer_id) ?? "Unknown"}</td>
                      <td className="p-4 text-slate-600">{territoryNameById.get(order.territory_id) ?? "-"}</td>
                      <td className="p-4 text-slate-600">{formatDate(order.order_date)}</td>
                      <td className="p-4 text-slate-600">{formatAmount(order.total_amount)}</td>
                      <td className="p-4"><OrderStatusBadge status={order.status} /></td>
                      <td className="p-4 text-right">
                        <Link href={`/orders/${order.id}`} className="inline-flex items-center gap-1 text-sm font-bold text-brand-700">
                          Open <ArrowRight size={14} />
                        </Link>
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
