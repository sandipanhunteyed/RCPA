export type OrderStatus = "pending" | "confirmed" | "dispatched" | "delivered" | "cancelled";

export type OrderItem = {
  id: string;
  product_id: string;
  product_name: string | null;
  quantity: string | number;
  unit_price: string | number | null;
  line_amount: string | number | null;
  mrp_snapshot: string | number | null;
  ptr_snapshot: string | number | null;
  pts_snapshot: string | number | null;
  tax_percent: string | number | null;
  discount_amount: string | number | null;
  scheme: string | null;
};

export type OrderListItem = {
  id: string;
  order_reference: string;
  retailer_visit_id: string;
  retailer_id: string;
  territory_id: string;
  beat_id: string | null;
  mr_user_id: string;
  order_date: string;
  status: OrderStatus;
  total_amount: string | number | null;
  subtotal_amount: string | number | null;
  discount_amount: string | number | null;
  tax_amount: string | number | null;
  grand_total: string | number | null;
  retailer_name: string | null;
  territory_name: string | null;
  beat_name: string | null;
  mr_name: string | null;
  created_at: string;
  updated_at: string;
};

export type OrderDetail = OrderListItem & {
  remarks: string | null;
  confirmed_at: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  items: OrderItem[];
};

export type OrderStatusUpdate = "confirmed" | "dispatched" | "delivered" | "cancelled";
