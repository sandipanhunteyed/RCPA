export type EntryStatus = "draft" | "submitted" | "archived";

export type SurveyValue = { field_key: string; field_id?: string; value: unknown };

export type SurveyEntryValue = { field_key: string; value_text?: string; value_number?: string | number; value_json?: unknown };

export type SurveyEntry = {
  id: string;
  company_id?: string;
  reference_code?: string | null;
  display_reference?: string | null;
  product_id: string;
  product_name?: string | null;
  template_id: string;
  template_name?: string | null;
  created_by?: string | null;
  submitted_by: string;
  submitted_by_name?: string | null;
  submitted_by_email?: string | null;
  status: EntryStatus;
  retailer_id?: string | null;
  retailer_name?: string | null;
  retailer_phone?: string | null;
  doctor_id?: string | null;
  doctor_name?: string | null;
  doctor_code?: string | null;
  doctor_phone?: string | null;
  hospital_id?: string | null;
  hospital_name?: string | null;
  territory_id?: string | null;
  area_name?: string | null;
  city?: string | null;
  gps_lat?: number | null;
  gps_lng?: number | null;
  created_at?: string;
  updated_at?: string;
  submitted_at?: string | null;
  archived_at?: string | null;
  captured_fields_count?: number | null;
  total_fields_count?: number | null;
  values: SurveyEntryValue[];
};

export type PendingSurveyMasterSelection = {
  source: "master_request";
  master_type: "doctor" | "retailer" | "hospital" | "competitor" | "territory";
  request_id: string;
  official_master_id: null;
  display_value: string;
  request_status: "submitted";
};

export type DynamicFormProps = {
  fields: import("./template").TemplateField[];
  initialValues?: Record<string, unknown>;
  locked?: boolean;
  onSave: (values: SurveyValue[], submit?: boolean) => Promise<void>;
};
