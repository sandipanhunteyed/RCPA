export type Page<T> = { items: T[]; total: number; page: number; size: number };

export type MasterRecord = {
  id: string;
  company_id?: string;
  name: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  sku?: string;
  code?: string;
  doctor_code?: string;
  phone?: string;
  alternate_phone?: string;
  email?: string;
  registration_number?: string;
  clinic?: string;
  address?: string;
  territory_id?: string;
  degree_id?: string;
  speciality_id?: string;
  hospital_id?: string;
  pincode?: string;
  area?: string;
  city?: string;
  district?: string;
  state?: string;
  region?: string;
  zone?: string;
  territory?: string;
  beat?: string;
  [key: string]: unknown;
};

export type Product = MasterRecord & { sku?: string; description?: string };

export type MasterImportMetadata = {
  master_key: string;
  display_name: string;
  sample_filename: string;
  accepted_headers: string[];
  required_headers: string[];
  optional_headers: string[];
  unique_fields: string[];
  relation_fields: string[];
  validation_rules: string[];
  import_behavior: string[];
  example_notes: string[];
  sample_headers: string[];
};

export type MasterImportResult = {
  created?: number;
  updated?: number;
  skipped?: number;
  failed?: number;
  total_rows?: number;
  valid_rows?: number;
  errors?: Array<{ row: number; field: string; message: string }>;
};
