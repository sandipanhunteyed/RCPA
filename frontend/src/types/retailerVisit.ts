import type { OrderStatus } from "@/types/order";

export type VisitStatus = "draft" | "checked_in" | "in_progress" | "submitted" | "cancelled";

export type NumericLike = string | number | null;

export type RetailerVisitListItem = {
  id: string;
  company_id: string;
  visit_reference: string;
  retailer_id: string;
  territory_id: string;
  beat_id: string | null;
  mr_user_id: string;
  visit_date: string;
  status: VisitStatus;
  started_at: string | null;
  completed_at: string | null;
  contact_person: string | null;
  visit_purpose: string | null;
  remarks: string | null;
  retailer_distance_meters: NumericLike;
  retailer_name: string | null;
  territory_name: string | null;
  beat_name: string | null;
  mr_name: string | null;
  created_at: string;
  updated_at: string;
};

export type RetailerVisitProduct = {
  id: string;
  retailer_visit_id: string;
  product_id: string;
  stock_available: boolean | null;
  current_stock_qty: NumericLike;
  monthly_sale_qty: NumericLike;
  purchase_qty: NumericLike;
  retailer_order_qty: NumericLike;
  estimated_prescription_count: number | null;
  mrp: NumericLike;
  ptr: NumericLike;
  pts: NumericLike;
  product_price_id: string | null;
  scheme: string | null;
  availability_status: string | null;
  observation: string | null;
  custom_values: Record<string, unknown>;
  row_order: number;
  created_at: string;
  updated_at: string;
};

export type RetailerVisitCompetitor = {
  id: string;
  retailer_visit_id: string;
  mapped_product_id: string | null;
  competitor_product_id: string | null;
  competitor_company_id: string | null;
  brand_name: string | null;
  pack: string | null;
  strength: string | null;
  mrp: NumericLike;
  ptr: NumericLike;
  pts: NumericLike;
  stock_qty: NumericLike;
  monthly_sale_qty: NumericLike;
  estimated_prescription_count: number | null;
  scheme: string | null;
  remarks: string | null;
  custom_values: Record<string, unknown>;
  row_order: number;
  created_at: string;
  updated_at: string;
};

export type RetailerVisitDoctorReference = {
  id: string;
  retailer_visit_id: string;
  doctor_id: string;
  practice_location_id: string | null;
  relationship_type: string | null;
  retailer_feedback: string | null;
  remarks: string | null;
  custom_values: Record<string, unknown>;
  row_order: number;
  created_at: string;
  updated_at: string;
};

export type PeriodType = "daily" | "weekly" | "monthly" | "visit_estimate";
export type ConfidenceLevel = "exact" | "high" | "medium" | "low";

export type RetailerVisitPrescription = {
  id: string;
  retailer_visit_id: string;
  doctor_id: string;
  practice_location_id: string | null;
  product_id: string | null;
  competitor_product_id: string | null;
  estimated_prescription_count: number;
  period_type: PeriodType;
  confidence_level: ConfidenceLevel | null;
  source: string | null;
  remarks: string | null;
  custom_values: Record<string, unknown>;
  row_order: number;
  created_at: string;
  updated_at: string;
};

export type RetailerVisitDetail = RetailerVisitListItem & {
  order_id: string | null;
  order_reference: string | null;
  order_status: OrderStatus | null;
  custom_values: Record<string, unknown>;
  check_in_latitude: NumericLike;
  check_in_longitude: NumericLike;
  check_in_accuracy_meters: NumericLike;
  check_in_at: string | null;
  check_in_location_source: string | null;
  check_in_permission_state: string | null;
  check_in_heading: NumericLike;
  check_in_speed: NumericLike;
  check_in_altitude: NumericLike;
  check_out_latitude: NumericLike;
  check_out_longitude: NumericLike;
  check_out_accuracy_meters: NumericLike;
  check_out_at: string | null;
  check_out_location_source: string | null;
  check_out_permission_state: string | null;
  check_out_heading: NumericLike;
  check_out_speed: NumericLike;
  check_out_altitude: NumericLike;
  location_exception_reason: string | null;
  products: RetailerVisitProduct[];
  competitors: RetailerVisitCompetitor[];
  doctor_references: RetailerVisitDoctorReference[];
  prescriptions: RetailerVisitPrescription[];
};

export type RetailerVisitCreatePayload = {
  retailer_id: string;
  territory_id: string;
  beat_id?: string | null;
  mr_user_id?: string | null;
  visit_date: string;
  contact_person?: string | null;
  visit_purpose?: string | null;
  remarks?: string | null;
  custom_values?: Record<string, unknown>;
};

export type RetailerVisitUpdatePayload = Partial<{
  visit_date: string;
  contact_person: string | null;
  visit_purpose: string | null;
  remarks: string | null;
  custom_values: Record<string, unknown>;
}>;

export type GpsCapturePayload = {
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  location_source: "gps" | "network" | "manual" | "imported" | "admin_corrected";
  permission_state: "granted" | "denied" | "unavailable" | "prompt";
  heading?: number | null;
  speed?: number | null;
  altitude?: number | null;
};

export type VisitCheckInPayload = GpsCapturePayload & { location_exception_reason?: string | null };
export type VisitCheckOutPayload = GpsCapturePayload;

export type AuditLogItem = {
  id: string;
  action: string;
  actor_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
};

export type RetailerVisitFilters = Partial<{
  status: VisitStatus;
  retailer_id: string;
  territory_id: string;
  beat_id: string;
  mr_user_id: string;
  visit_date_from: string;
  visit_date_to: string;
  search: string;
  page: number;
  size: number;
}>;
