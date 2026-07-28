import { Badge } from "@/components/ui/badge";
import type { OrderStatus } from "@/types/order";

const TONE: Record<OrderStatus, "green" | "amber" | "blue" | "slate" | "red"> = {
  pending: "amber",
  confirmed: "blue",
  dispatched: "blue",
  delivered: "green",
  cancelled: "red",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={TONE[status]}>{status.charAt(0).toUpperCase() + status.slice(1)}</Badge>;
}
