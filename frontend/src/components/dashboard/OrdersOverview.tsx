"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock3, ShoppingCart, Wallet } from "lucide-react";
import { Card } from "@/components/ui/card";
import { InlineStat } from "@/components/dashboard/InlineStat";
import { OrderStatusBadge } from "@/components/orders/OrderStatusBadge";
import { fetchOrders } from "@/lib/orderApi";
import { hasPermission } from "@/lib/permissions";
import type { UserMe } from "@/types/auth";

function today() {
  return new Date().toLocaleDateString("en-CA");
}

function formatAmount(value: number) {
  return `Rs ${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

/** Dashboard-only read of the existing Orders feature -- reuses the same /orders
 * endpoint the dedicated Orders pages use, aggregating today's page client-side. */
export function OrdersOverview({ user }: { user: UserMe | undefined }) {
  const todayStr = today();
  const canView = hasPermission(user, "orders.view");

  const orders = useQuery({
    queryKey: ["dashboard-orders-today", todayStr],
    queryFn: () => fetchOrders({ date_from: todayStr, date_to: todayStr, size: 200 }),
    enabled: canView,
  });

  if (!canView) return null;

  const items = orders.data?.items ?? [];
  const pendingCount = items.filter((item) => item.status === "pending").length;
  const deliveredCount = items.filter((item) => item.status === "delivered").length;
  const totalValue = items.reduce((sum, item) => sum + Number(item.total_amount ?? 0), 0);
  const recent = [...items].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 6);

  return (
    <Card className="flex flex-col p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="section-title">Orders -- Today</h2>
          <p className="muted-copy">Orders collected by MRs from retailer visits.</p>
        </div>
        <Link href="/orders" className="text-xs font-bold text-brand-700 underline">
          View All Orders
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        <InlineStat label="Today's Orders" value={orders.data?.total ?? 0} icon={ShoppingCart} />
        <InlineStat label="Pending" value={pendingCount} icon={Clock3} />
        <InlineStat label="Delivered" value={deliveredCount} icon={CheckCircle2} />
        <InlineStat label="Order Value" value={formatAmount(totalValue)} icon={Wallet} />
      </div>

      <div className="mt-5">
        {orders.isLoading ? (
          <p className="text-sm text-slate-500">Loading today's orders...</p>
        ) : !recent.length ? (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">No orders placed yet today.</p>
        ) : (
          <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-100">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                <tr>
                  <th className="p-3">Order</th>
                  <th className="p-3">Retailer</th>
                  <th className="p-3">MR</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Amount</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((order) => (
                  <tr key={order.id} className="border-t border-slate-100">
                    <td className="p-3 font-bold text-slate-800">{order.order_reference}</td>
                    <td className="p-3 text-slate-600">{order.retailer_name ?? "-"}</td>
                    <td className="p-3 text-slate-600">{order.mr_name ?? "-"}</td>
                    <td className="p-3"><OrderStatusBadge status={order.status} /></td>
                    <td className="p-3 text-slate-600">{order.total_amount === null ? "-" : formatAmount(Number(order.total_amount))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}
