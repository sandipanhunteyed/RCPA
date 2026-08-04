"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock3, PackageCheck, Truck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { InlineStat } from "@/components/dashboard/InlineStat";
import { fetchOrders } from "@/lib/orderApi";
import { hasPermission } from "@/lib/permissions";
import type { UserMe } from "@/types/auth";

function today() {
  return new Date().toLocaleDateString("en-CA");
}

/** Operational fulfilment queue for staff whose job is moving orders through the pipeline --
 * distinct from OrdersOverview's "today's orders" feed, this counts everything still awaiting
 * action (not just today's) so nothing pending from an earlier day is lost from view. Shown
 * only to users with orders.manage who are not already full Admin (Admins get the full Orders
 * section and don't need a narrower dashboard summary of it). */
export function OrderFulfilmentOverview({ user }: { user: UserMe | undefined }) {
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const canFulfil = hasPermission(user, "orders.manage") && !isAdmin;
  const todayStr = today();

  const pending = useQuery({ queryKey: ["fulfilment-pending"], queryFn: () => fetchOrders({ status: "pending", size: 1 }), enabled: canFulfil });
  const confirmed = useQuery({ queryKey: ["fulfilment-confirmed"], queryFn: () => fetchOrders({ status: "confirmed", size: 1 }), enabled: canFulfil });
  const dispatchedToday = useQuery({
    queryKey: ["fulfilment-dispatched-today", todayStr],
    queryFn: () => fetchOrders({ status: "dispatched", date_from: todayStr, date_to: todayStr, size: 1 }),
    enabled: canFulfil,
  });
  const deliveredToday = useQuery({
    queryKey: ["fulfilment-delivered-today", todayStr],
    queryFn: () => fetchOrders({ status: "delivered", date_from: todayStr, date_to: todayStr, size: 1 }),
    enabled: canFulfil,
  });

  if (!canFulfil) return null;

  return (
    <Card className="p-5">
      <div className="mb-4">
        <h2 className="section-title">Order Fulfilment Queue</h2>
        <p className="muted-copy">Orders waiting on you to confirm, dispatch or deliver.</p>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        <InlineStat label="Pending Confirmation" value={pending.data?.total ?? 0} icon={Clock3} />
        <InlineStat label="Ready to Dispatch" value={confirmed.data?.total ?? 0} icon={PackageCheck} />
        <InlineStat label="Dispatched Today" value={dispatchedToday.data?.total ?? 0} icon={Truck} />
        <InlineStat label="Delivered Today" value={deliveredToday.data?.total ?? 0} icon={CheckCircle2} />
      </div>
    </Card>
  );
}
