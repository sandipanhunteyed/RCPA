"use client";

import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, CheckCircle2, PackageCheck, Truck } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { OrderStatusBadge } from "@/components/orders/OrderStatusBadge";
import { fetchOrder, updateOrderStatus } from "@/lib/orderApi";
import { hasPermission } from "@/lib/permissions";
import { useProducts, useRetailer, useTerritory, useUserById } from "@/lib/visitMasterOptions";
import { useAuthStore } from "@/stores/authStore";
import type { OrderStatus, OrderStatusUpdate } from "@/types/order";

const NEXT_STATUSES: Record<OrderStatus, { status: OrderStatusUpdate; label: string; icon: typeof CheckCircle2; variant: "primary" | "danger" }[]> = {
  pending: [
    { status: "confirmed", label: "Confirm Order", icon: CheckCircle2, variant: "primary" },
    { status: "cancelled", label: "Cancel Order", icon: Ban, variant: "danger" },
  ],
  confirmed: [
    { status: "dispatched", label: "Mark Dispatched", icon: Truck, variant: "primary" },
    { status: "cancelled", label: "Cancel Order", icon: Ban, variant: "danger" },
  ],
  dispatched: [{ status: "delivered", label: "Mark Delivered", icon: PackageCheck, variant: "primary" }],
  delivered: [],
  cancelled: [],
};

function formatDateTime(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-GB");
}

function formatAmount(value: string | number | null) {
  if (value === null || value === undefined) return "-";
  return `Rs ${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export default function OrderDetailPage() {
  const params = useParams<{ orderId: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const canManage = hasPermission(user, "orders.manage");

  const order = useQuery({ queryKey: ["order", params.orderId], queryFn: () => fetchOrder(params.orderId) });
  const retailer = useRetailer(order.data?.retailer_id);
  const territory = useTerritory(order.data?.territory_id);
  const mr = useUserById(order.data?.mr_user_id);
  const products = useProducts();
  const productNameById = new Map((products.data ?? []).map((product) => [product.id, String(product.name)]));

  const updateStatus = useMutation({
    mutationFn: (status: OrderStatusUpdate) => updateOrderStatus(params.orderId, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["order", params.orderId] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      toast({ title: "Order updated", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not update the order", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  if (order.isLoading) {
    return (
      <AppShell>
        <Card className="p-6 text-sm text-slate-500">Loading order...</Card>
      </AppShell>
    );
  }
  if (order.isError || !order.data) {
    return (
      <AppShell>
        <Card className="p-6 text-sm text-rose-600">Could not load this order. It may not exist or you may not have access.</Card>
      </AppShell>
    );
  }

  const data = order.data;
  const nextActions = NEXT_STATUSES[data.status] ?? [];

  return (
    <AppShell>
      <div className="space-y-5">
        <Button type="button" variant="ghost" onClick={() => router.push("/orders")}>
          <ArrowLeft size={15} /> Back to Orders
        </Button>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Order</p>
            <h2 className="text-2xl font-black tracking-tight text-brand-900">{data.order_reference}</h2>
          </div>
          <OrderStatusBadge status={data.status} />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-4">
            <p className="text-xs font-black uppercase text-slate-400">Retailer</p>
            <p className="mt-1 font-bold text-slate-800">{retailer.data?.name ?? "Loading..."}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-black uppercase text-slate-400">Collected By</p>
            <p className="mt-1 font-bold text-slate-800">{mr.data?.name ?? "Loading..."}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-black uppercase text-slate-400">Territory</p>
            <p className="mt-1 font-bold text-slate-800">{String(territory.data?.area ?? territory.data?.name ?? "Loading...")}</p>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 p-4">
            <h3 className="font-black text-brand-900">Line Items</h3>
            <p className="text-sm text-slate-500">Order Date: {new Date(`${data.order_date}T00:00:00`).toLocaleDateString("en-GB")}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="p-4">Product</th>
                  <th className="p-4">Quantity</th>
                  <th className="p-4">Unit Price</th>
                  <th className="p-4">Line Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id} className="border-t border-slate-100">
                    <td className="p-4 font-bold text-slate-800">{productNameById.get(item.product_id) ?? "Unknown"}</td>
                    <td className="p-4 text-slate-600">{Number(item.quantity)}</td>
                    <td className="p-4 text-slate-600">{formatAmount(item.unit_price)}</td>
                    <td className="p-4 text-slate-600">{formatAmount(item.line_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 p-4">
            <p className="text-sm font-bold text-slate-700">Total</p>
            <p className="text-lg font-black text-brand-900">{formatAmount(data.total_amount)}</p>
          </div>
        </Card>

        <Card className="p-4">
          <h3 className="font-black text-brand-900">Timeline</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-xs text-slate-400">Confirmed</p><p className="text-sm font-bold text-slate-700">{formatDateTime(data.confirmed_at)}</p></div>
            <div><p className="text-xs text-slate-400">Dispatched</p><p className="text-sm font-bold text-slate-700">{formatDateTime(data.dispatched_at)}</p></div>
            <div><p className="text-xs text-slate-400">Delivered</p><p className="text-sm font-bold text-slate-700">{formatDateTime(data.delivered_at)}</p></div>
            <div><p className="text-xs text-slate-400">Cancelled</p><p className="text-sm font-bold text-slate-700">{formatDateTime(data.cancelled_at)}</p></div>
          </div>
        </Card>

        {canManage && nextActions.length > 0 && (
          <Card className="flex flex-wrap gap-3 p-4">
            {nextActions.map((action) => (
              <Button key={action.status} type="button" variant={action.variant} disabled={updateStatus.isPending} onClick={() => updateStatus.mutate(action.status)}>
                <action.icon size={15} /> {action.label}
              </Button>
            ))}
          </Card>
        )}
        {!canManage && nextActions.length > 0 && <p className="text-xs text-slate-400">You have view-only access to orders.</p>}
      </div>
    </AppShell>
  );
}
