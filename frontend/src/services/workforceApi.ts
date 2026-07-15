import { api, downloadBinary, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";
import type {
  AssignmentMutationPayload,
  EmployeeAssignments,
  EmployeeCreatePayload,
  EmployeeImportCommitResponse,
  EmployeeImportMetadata,
  EmployeeImportPreviewResponse,
  EmployeeRecord,
  EmployeeUpdatePayload,
  HierarchyEmployeeDetail,
  HierarchyTreeResponse,
  ManagerHistoryRecord,
  TerritoryHistoryRecord,
  WorkforceFilters,
  WorkforceMasterRecord,
  WorkforceSummary,
} from "@/types/workforce";

function buildWorkforceQuery(filters: WorkforceFilters = {}) {
  return pageUrl("/employees", filters);
}

export const workforceApi = {
  listEmployees(filters: WorkforceFilters = {}) {
    return api<Page<EmployeeRecord>>(buildWorkforceQuery(filters));
  },
  getEmployee(userId: string) {
    return api<EmployeeRecord>(`/employees/${userId}`);
  },
  createEmployee(payload: EmployeeCreatePayload) {
    return api<EmployeeRecord>("/employees", { method: "POST", body: JSON.stringify(payload) });
  },
  updateEmployee(userId: string, payload: EmployeeUpdatePayload) {
    return api<EmployeeRecord>(`/employees/${userId}`, { method: "PATCH", body: JSON.stringify(payload) });
  },
  activateEmployee(userId: string) {
    return api<EmployeeRecord>(`/employees/${userId}/activate`, { method: "POST" });
  },
  deactivateEmployee(userId: string) {
    return api<EmployeeRecord>(`/employees/${userId}/deactivate`, { method: "POST" });
  },
  listAssignments(userId: string) {
    return api<EmployeeAssignments>(`/employees/${userId}/assignments`);
  },
  getManagerHistory(userId: string) {
    return api<ManagerHistoryRecord[]>(`/employees/${userId}/manager-history`);
  },
  getTerritoryHistory(userId: string) {
    return api<TerritoryHistoryRecord[]>(`/employees/${userId}/territory-history`);
  },
  assignManager(userId: string, payload: { manager_id?: string | null; effective_from?: string | null }) {
    return api<{ assignment_id?: string | null; manager_id?: string | null }>(`/employees/${userId}/manager-assignments`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  assignTerritory(userId: string, payload: { territory_id?: string | null; effective_from?: string | null }) {
    return api<{ assignment_id?: string | null; territory_id?: string | null }>(`/employees/${userId}/territory-assignments`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  updateManagerAssignment(assignmentId: string, payload: AssignmentMutationPayload & { effective_to?: string | null; is_active?: boolean }) {
    return api<{ assignment_id?: string | null }>(`/employee-manager-assignments/${assignmentId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  updateTerritoryAssignment(assignmentId: string, payload: AssignmentMutationPayload & { effective_to?: string | null; is_active?: boolean }) {
    return api<{ assignment_id?: string | null }>(`/employee-territory-assignments/${assignmentId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  getHierarchy(filters: Record<string, string | boolean | undefined> = {}) {
    return api<HierarchyTreeResponse>(pageUrl("/workforce/hierarchy", filters));
  },
  getHierarchyDetail(userId: string) {
    return api<HierarchyEmployeeDetail>(`/workforce/hierarchy/${userId}`);
  },
  getSummary() {
    return api<WorkforceSummary>("/workforce/summary");
  },
  getImportMetadata() {
    return api<EmployeeImportMetadata>("/employees/import-metadata");
  },
  async downloadSampleCsv() {
    return downloadBinary("/employees/sample.csv");
  },
  async previewImport(file: File) {
    const formData = new FormData();
    formData.append("file", file);
    return api<EmployeeImportPreviewResponse>("/employees/bulk-import/preview", { method: "POST", body: formData });
  },
  async commitImport(file: File, previewToken: string) {
    const formData = new FormData();
    formData.append("preview_token", previewToken);
    formData.append("file", file);
    return api<EmployeeImportCommitResponse>("/employees/bulk-import/commit", { method: "POST", body: formData });
  },
  async exportCsv(filters: WorkforceFilters = {}) {
    return downloadBinary("/employees/export.csv", "employees.csv", Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value === undefined || value === null ? "" : String(value)])));
  },
  listDivisions(search = "") {
    return api<Page<WorkforceMasterRecord>>(pageUrl("/divisions", { search, size: 200 }));
  },
  listDesignations(search = "") {
    return api<Page<WorkforceMasterRecord>>(pageUrl("/designations", { search, size: 200 }));
  },
  listZones(search = "") {
    return api<Page<WorkforceMasterRecord>>(pageUrl("/zones", { search, size: 200 }));
  },
  listRegions(search = "") {
    return api<Page<WorkforceMasterRecord>>(pageUrl("/regions", { search, size: 200 }));
  },
};
