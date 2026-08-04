export type VisitFieldType =
  | "text"
  | "textarea"
  | "number"
  | "decimal"
  | "date"
  | "time"
  | "datetime"
  | "checkbox"
  | "radio"
  | "select"
  | "multiselect"
  | "currency"
  | "gps"
  | "attachment";

export type VisitOptionsSource =
  | "retailers"
  | "doctors"
  | "practice_locations"
  | "products"
  | "competitors"
  | "hospitals"
  | "territories"
  | "beats"
  | "regions"
  | "zones"
  | "specialities"
  | "degrees"
  | "divisions"
  | "designations"
  | "companies"
  | "employees"
  | "static";

export type VisitSectionKey =
  | "visit_context"
  | "product_observation"
  | "competitor_observation"
  | "doctor_references"
  | "prescription_observation"
  | "visit_outcome"
  | "attachments";

export type VisitFieldValidationRules = Partial<{
  minimum: number;
  maximum: number;
  regex: string;
  allowed_values: unknown[];
  minimum_length: number;
  maximum_length: number;
  required_when: Record<string, unknown>;
  visible_when: Record<string, unknown>;
}>;

export type VisitTemplateField = {
  id: string;
  section_id: string;
  field_key: string;
  label: string;
  placeholder: string | null;
  help_text: string | null;
  field_type: VisitFieldType;
  required: boolean;
  visible: boolean;
  readonly: boolean;
  default_value: unknown;
  sort_order: number;
  validation_json: VisitFieldValidationRules | null;
  options_source: VisitOptionsSource;
  options_json: unknown;
  created_at: string;
  updated_at: string;
};

export type VisitTemplateSection = {
  id: string;
  visit_template_id: string;
  section_key: VisitSectionKey;
  label: string;
  description: string | null;
  icon: string | null;
  sort_order: number;
  is_enabled: boolean;
  is_collapsible: boolean;
  fields: VisitTemplateField[];
  created_at: string;
  updated_at: string;
};

export type VisitTemplateActiveProduct = {
  id: string;
  product_id: string;
  product_name: string | null;
};

export type RadiusBehavior = "warn" | "block";

export type VisitTemplateDetail = {
  id: string;
  company_id: string;
  name: string;
  description: string | null;
  is_default: boolean;
  is_active: boolean;
  version: number;
  gps_required: boolean;
  checkin_required: boolean;
  checkout_required: boolean;
  minimum_accuracy: string | number | null;
  allowed_radius: string | number | null;
  radius_behavior: RadiusBehavior;
  manual_override_allowed: boolean;
  manual_override_reason_required: boolean;
  draft_enabled: boolean;
  auto_start_after_checkin: boolean;
  allow_cancel: boolean;
  allow_duplicate_visit_same_day: boolean;
  require_visit_outcome: boolean;
  require_product: boolean;
  require_doctor_reference: boolean;
  require_prescription: boolean;
  attachments_enabled: boolean;
  max_files: number | null;
  allowed_extensions: string[] | null;
  maximum_size: number | null;
  photo_required: boolean;
  notify_manager_submit: boolean;
  notify_admin_submit: boolean;
  notify_mr_approval: boolean;
  show_product_report: boolean;
  show_doctor_report: boolean;
  show_competitor_report: boolean;
  show_gps_report: boolean;
  role_visibility: Record<string, string[]>;
  sections: VisitTemplateSection[];
  active_products: VisitTemplateActiveProduct[];
  created_at: string;
  updated_at: string;
};
