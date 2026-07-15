import type { Page } from "@/types/master";

export type WorkforceMasterRecord = {
  id: string;
  company_id: string;
  name: string;
  code?: string | null;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type EmployeeRecord = {
  id: string;
  company_id: string;
  name: string;
  email: string;
  phone?: string | null;
  role_id: string;
  role_name?: string | null;
  role_code?: string | null;
  territory_id?: string | null;
  territory_name?: string | null;
  zone_id?: string | null;
  zone_name?: string | null;
  region_id?: string | null;
  region_name?: string | null;
  manager_id?: string | null;
  manager_name?: string | null;
  employee_code?: string | null;
  designation_id?: string | null;
  designation_name?: string | null;
  division_id?: string | null;
  division_name?: string | null;
  work_type?: string | null;
  joining_date?: string | null;
  employment_status?: string | null;
  is_active: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
};

export type EmployeeCreatePayload = {
  name: string;
  email: string;
  password: string;
  role_id: string;
  phone?: string | null;
  employee_code?: string | null;
  designation_id?: string | null;
  division_id?: string | null;
  work_type?: string | null;
  joining_date?: string | null;
  employment_status?: string | null;
  is_active: boolean;
};

export type EmployeeUpdatePayload = Partial<Omit<EmployeeCreatePayload, "password">> & {
  password?: string | null;
};

export type AssignmentMutationPayload = {
  effective_from?: string | null;
  manager_id?: string | null;
  territory_id?: string | null;
};

export type ManagerAssignmentRecord = {
  id: string;
  company_id: string;
  user_id: string;
  manager_id?: string | null;
  manager_name?: string | null;
  effective_from: string;
  effective_to?: string | null;
  is_primary: boolean;
  is_active: boolean;
  assigned_by?: string | null;
  created_at: string;
  updated_at: string;
};

export type TerritoryAssignmentRecord = {
  id: string;
  company_id: string;
  user_id: string;
  territory_id?: string | null;
  territory_name?: string | null;
  zone_name?: string | null;
  region_name?: string | null;
  effective_from: string;
  effective_to?: string | null;
  is_primary: boolean;
  is_active: boolean;
  assigned_by?: string | null;
  created_at: string;
  updated_at: string;
};

export type EmployeeAssignments = {
  manager_assignments: ManagerAssignmentRecord[];
  territory_assignments: TerritoryAssignmentRecord[];
};

export type ManagerHistoryRecord = {
  assignment_id: string;
  manager_id?: string | null;
  manager_name?: string | null;
  manager_employee_code?: string | null;
  effective_from: string;
  effective_to?: string | null;
  is_primary: boolean;
  is_active: boolean;
  assigned_by_id?: string | null;
  assigned_by_name?: string | null;
  created_at: string;
  updated_at: string;
};

export type TerritoryHistoryRecord = {
  assignment_id: string;
  territory_id?: string | null;
  territory_name?: string | null;
  area?: string | null;
  zone?: string | null;
  region?: string | null;
  effective_from: string;
  effective_to?: string | null;
  is_primary: boolean;
  is_active: boolean;
  assigned_by_id?: string | null;
  assigned_by_name?: string | null;
  created_at: string;
  updated_at: string;
};

export type HierarchyNode = {
  user_id: string;
  employee_code?: string | null;
  full_name: string;
  email: string;
  phone?: string | null;
  role_id?: string | null;
  role_name?: string | null;
  designation_id?: string | null;
  designation_name?: string | null;
  division_id?: string | null;
  division_name?: string | null;
  manager_id?: string | null;
  manager_name?: string | null;
  territory_id?: string | null;
  territory_name?: string | null;
  territory_area?: string | null;
  zone_name?: string | null;
  region_name?: string | null;
  employment_status?: string | null;
  account_active: boolean;
  direct_report_count: number;
  total_descendant_count: number;
  warning?: string | null;
  children: HierarchyNode[];
};

export type HierarchyTreeResponse = {
  items: HierarchyNode[];
  warnings: string[];
};

export type ReportingChainItem = {
  user_id: string;
  employee_code?: string | null;
  full_name: string;
  role_name?: string | null;
  designation_name?: string | null;
  territory_name?: string | null;
};

export type HierarchyEmployeeDetail = {
  employee: EmployeeRecord;
  manager_chain: ReportingChainItem[];
  direct_reports: EmployeeRecord[];
  descendants: EmployeeRecord[];
  active_manager_assignment?: ManagerHistoryRecord | null;
  active_territory_assignment?: TerritoryHistoryRecord | null;
  manager_assignment_history: ManagerHistoryRecord[];
  territory_assignment_history: TerritoryHistoryRecord[];
  warnings: string[];
};

export type WorkforceSummary = {
  total_employees: number;
  active_accounts: number;
  inactive_accounts: number;
  active_employment: number;
  inactive_employment: number;
  employees_without_manager: number;
  employees_without_territory: number;
  employees_without_designation: number;
  managers_count: number;
  field_staff_count: number;
  divisions_count: number;
  territories_count: number;
};

export type EmployeeImportRowPreview = {
  row_number: number;
  original_data: Record<string, string>;
  normalized_data: Record<string, unknown>;
  action: "create" | "update" | "skip" | "invalid";
  status: "valid" | "warning" | "invalid";
  warnings: string[];
  errors: Array<{ field?: string; message: string }>;
  resolved_references: Record<string, { id: string; label?: string } | null>;
};

export type EmployeeImportPreviewResponse = {
  preview_token: string;
  total_rows: number;
  valid_rows: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  rows: EmployeeImportRowPreview[];
  errors: Array<{ row?: number; field?: string; message: string }>;
};

export type EmployeeImportCommitRow = {
  row_number: number;
  action: "created" | "updated" | "skipped" | "failed";
  employee_id?: string | null;
  employee_code?: string | null;
  name?: string | null;
  warnings: string[];
  errors: Array<{ field?: string; message: string }>;
};

export type EmployeeImportCommitResponse = {
  total_rows: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  warnings: string[];
  row_results: EmployeeImportCommitRow[];
};

export type EmployeeImportMetadata = {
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

export type WorkforceFilters = {
  search?: string;
  role_id?: string;
  designation_id?: string;
  division_id?: string;
  manager_id?: string;
  territory_id?: string;
  zone_id?: string;
  region_id?: string;
  work_type?: string;
  employment_status?: string;
  is_active?: boolean;
  page?: number;
  size?: number;
  sort?: string;
};

export type WorkforcePage = Page<EmployeeRecord>;
