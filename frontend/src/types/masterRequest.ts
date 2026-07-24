export type MasterRequestType = "doctor" | "retailer" | "hospital" | "competitor" | "territory" | "retailer_location_update" | "beat" | "practice_location";

export type MasterRequestStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "returned"
  | "approved"
  | "rejected"
  | "merged"
  | "cancelled";

export type DuplicateMatch = {
  source: "official_master" | "pending_request";
  entity_type: string;
  entity_id?: string | null;
  label: string;
  reason: string;
  score: number;
};

export type MasterRequestValue = {
  id: string;
  field_key: string;
  field_label?: string | null;
  value_text?: string | null;
  value_json?: unknown;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type MasterRequestComment = {
  id: string;
  author_user_id: string;
  author_name: string;
  body: string;
  is_internal: boolean;
  status_marker?: string | null;
  created_at: string;
  updated_at: string;
};

export type MasterRequestLink = {
  id: string;
  link_type: string;
  target_entity_type: string;
  target_entity_id?: string | null;
  target_label?: string | null;
  link_metadata?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

export type MasterRequestSummary = {
  id: string;
  company_id: string;
  requester_user_id: string;
  requester_name: string;
  reviewer_user_id?: string | null;
  reviewer_name?: string | null;
  master_type: MasterRequestType;
  status: MasterRequestStatus;
  requested_name: string;
  description?: string | null;
  duplicate_snapshot?: { matches?: DuplicateMatch[] } | null;
  created_master_type?: string | null;
  created_master_id?: string | null;
  submitted_at?: string | null;
  reviewed_at?: string | null;
  resolved_at?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type MasterRequestDetail = MasterRequestSummary & {
  values: MasterRequestValue[];
  comments: MasterRequestComment[];
  links: MasterRequestLink[];
  duplicate_matches: DuplicateMatch[];
};

export type MasterRequestPage = {
  items: MasterRequestSummary[];
  total: number;
  page: number;
  size: number;
};

export type MasterRequestActionResult = {
  request: MasterRequestDetail;
  message: string;
};

export type MasterRequestDuplicateCheckResult = {
  master_type: MasterRequestType;
  requested_name: string;
  normalized_name: string;
  matches: DuplicateMatch[];
};

export type DoctorRequestValues = {
  name: string;
  phone?: string | null;
  registration_number?: string | null;
  territory_id?: string | null;
  hospital_id?: string | null;
  speciality_id?: string | null;
  degree_id?: string | null;
  address?: string | null;
};

export type RetailerRequestValues = {
  name: string;
  contact_person?: string | null;
  phone?: string | null;
  territory_id?: string | null;
  address?: string | null;
  gst?: string | null;
};

export type HospitalRequestValues = {
  name: string;
  hospital_type?: string | null;
  phone?: string | null;
  email?: string | null;
  territory_id?: string | null;
  address?: string | null;
};

export type CompetitorRequestValues = {
  name: string;
  company_master_id?: string | null;
  product_id?: string | null;
  brand?: string | null;
  pack?: string | null;
  strength?: string | null;
  mrp?: string | number | null;
  ptr?: string | number | null;
  pts?: string | number | null;
  category?: string | null;
};

export type TerritoryRequestValues = {
  name: string;
  pincode?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  region_id?: string | null;
  zone_id?: string | null;
  beat?: string | null;
  area?: string | null;
};

export type RetailerLocationUpdateRequestValues = {
  retailer_id: string;
  retailer_name?: string | null;
  latitude: number;
  longitude: number;
  location_accuracy_meters?: number | null;
  location_source: string;
};

export type BeatRequestValues = {
  name: string;
  territory_id: string;
  code?: string | null;
  description?: string | null;
};

export type PracticeLocationRequestValues = {
  doctor_id: string;
  location_type?: string | null;
  clinic_name?: string | null;
  hospital_id?: string | null;
  retailer_id?: string | null;
  address?: string | null;
  territory_id?: string | null;
  pincode?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  contact_number?: string | null;
  appointment_required?: boolean | null;
  consultation_fee?: string | number | null;
};

export type MasterRequestValuesByType = {
  doctor: DoctorRequestValues;
  retailer: RetailerRequestValues;
  hospital: HospitalRequestValues;
  competitor: CompetitorRequestValues;
  territory: TerritoryRequestValues;
  retailer_location_update: RetailerLocationUpdateRequestValues;
  beat: BeatRequestValues;
  practice_location: PracticeLocationRequestValues;
};

export type MasterRequestValues = MasterRequestValuesByType[MasterRequestType];

export type PendingMasterReference = {
  source: "master_request";
  master_type: MasterRequestType;
  official_master_id: null;
  request_id: string;
  display_value: string;
};

export type OfficialMasterReference = {
  source: "official_master";
  master_type: MasterRequestType;
  official_master_id: string;
  request_id: string | null;
  display_value: string;
};

export type MasterReferenceValue = PendingMasterReference | OfficialMasterReference;
