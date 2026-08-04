export type FieldType = "text" | "number" | "phone" | "dropdown" | "multi_select" | "date" | "textarea" | "boolean" | "currency" | "gps" | "file";

export type OptionsSource =
  | "static"
  | "product_master"
  | "retailer_master"
  | "competitor_master"
  | "doctor_master"
  | "hospital_master"
  | "territory_master"
  | "speciality_master"
  | "degree_master"
  | "company_master"
  | "role_master"
  | "employee_master"
  | "division_master"
  | "designation_master"
  | "zone_master"
  | "region_master"
  | "beat_master"
  | "practice_location_master";

export type TemplateField = {
  id: string;
  template_id: string;
  field_key: string;
  label: string;
  field_type: FieldType;
  required: boolean;
  sort_order: number;
  placeholder?: string;
  options_source: OptionsSource;
  options_json?: unknown;
  auto_master_mapping?: string;
  section?: string;
  is_active: boolean;
};

export type SurveyTemplate = {
  id: string;
  company_id: string;
  product_id: string;
  name: string;
  description?: string;
  target_count: number;
  is_active: boolean;
  fields: TemplateField[];
};
