import { api, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";
import type { OrderDetail, OrderListItem, OrderStatusUpdate } from "@/types/order";

const BASE = "/orders";

export type OrderFilters = Partial<{
  status: string;
  retailer_id: string;
  territory_id: string;
  product_id: string;
  mr_user_id: string;
  date_from: string;
  date_to: string;
  search: string;
  page: number;
  size: number;
}>;

export function fetchOrders(filters: OrderFilters = {}) {
  return api<Page<OrderListItem>>(pageUrl(BASE, filters));
}

export function fetchOrder(id: string) {
  return api<OrderDetail>(`${BASE}/${id}`);
}

export function updateOrderStatus(id: string, status: OrderStatusUpdate, remarks?: string) {
  return api<OrderDetail>(`${BASE}/${id}/status`, { method: "POST", body: JSON.stringify({ status, remarks }) });
}
