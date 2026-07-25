import { api, pageUrl } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import type { Page } from "@/types/master";
import type {
  VisitFieldType,
  VisitFieldValidationRules,
  VisitOptionsSource,
  VisitTemplateDetail,
  VisitTemplateField,
  VisitTemplateSection,
} from "@/types/visitTemplate";

const BASE = "/visit-templates";

type VisitTemplateSummary = { id: string; is_default: boolean; is_active: boolean };

export function fetchVisitTemplateDetail(id: string) {
  return api<VisitTemplateDetail>(`${BASE}/${id}`);
}

/** The Retailer Visit workspace always renders against the company's single active default
 * template (Phase 4). Returns null when none exists so the UI can show a configuration error
 * instead of inventing a frontend-only template. */
export async function fetchDefaultVisitTemplate(): Promise<VisitTemplateDetail | null> {
  const list = await api<Page<VisitTemplateSummary>>(pageUrl(BASE, { size: 100 }));
  const items = normalizeApiList<VisitTemplateSummary>(list);
  const active = items.find((item) => item.is_default && item.is_active);
  if (!active) return null;
  return fetchVisitTemplateDetail(active.id);
}

export type VisitTemplateListItem = { id: string; name: string; is_default: boolean; is_active: boolean; updated_at: string };

export async function listVisitTemplates() {
  const list = await api<Page<VisitTemplateListItem>>(pageUrl(BASE, { size: 100 }));
  return normalizeApiList<VisitTemplateListItem>(list);
}

/** Admin-only: create a new Visit Template. Sections auto-seed server-side (Phase 4 behavior,
 * unchanged) -- this just calls the existing endpoint, it never invents sections client-side. */
export function createVisitTemplate(name: string) {
  return api<VisitTemplateDetail>(BASE, { method: "POST", body: JSON.stringify({ name }) });
}

/** Admin-only: makes this template the company's single default + active template, reusing the
 * existing activate endpoint (which already handles clearing any other default). */
export function activateVisitTemplate(id: string) {
  return api<VisitTemplateDetail>(`${BASE}/${id}/activate`, { method: "POST" });
}

export function cloneVisitTemplate(id: string, name?: string) {
  return api<VisitTemplateDetail>(`${BASE}/${id}/clone`, { method: "POST", body: JSON.stringify({ name: name ?? null }) });
}

export function deleteVisitTemplate(id: string) {
  return api<{ ok: boolean }>(`${BASE}/${id}`, { method: "DELETE" });
}

export function setVisitTemplateActiveProducts(id: string, productIds: string[]) {
  return api<VisitTemplateDetail>(`${BASE}/${id}/active-products`, { method: "PUT", body: JSON.stringify({ product_ids: productIds }) });
}

/** Every field of VisitTemplateUpdate on the backend (General / GPS Rules / Workflow /
 * Notifications / Role Visibility tabs all funnel through this single existing endpoint --
 * each tab only ever sends the subset of keys it owns). */
export type VisitTemplateUpdatePayload = Partial<{
  name: string;
  description: string | null;
  is_active: boolean;
  gps_required: boolean;
  checkin_required: boolean;
  checkout_required: boolean;
  minimum_accuracy: number | null;
  allowed_radius: number | null;
  radius_behavior: "warn" | "block";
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
}>;

export function updateVisitTemplate(id: string, patch: VisitTemplateUpdatePayload) {
  return api<VisitTemplateDetail>(`${BASE}/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export type VisitTemplateSectionUpdatePayload = Partial<{
  label: string;
  description: string | null;
  icon: string | null;
  sort_order: number;
  is_enabled: boolean;
  is_collapsible: boolean;
}>;

export function updateVisitTemplateSection(templateId: string, sectionId: string, patch: VisitTemplateSectionUpdatePayload) {
  return api<VisitTemplateSection>(`${BASE}/${templateId}/sections/${sectionId}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export function reorderVisitTemplateSections(templateId: string, sections: { section_id: string; sort_order: number }[]) {
  return api<VisitTemplateSection[]>(`${BASE}/${templateId}/sections/reorder`, { method: "POST", body: JSON.stringify({ sections }) });
}

export type VisitTemplateFieldPayload = Partial<{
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
}>;

export function createVisitTemplateField(templateId: string, sectionId: string, data: VisitTemplateFieldPayload & { field_key: string; label: string }) {
  return api<VisitTemplateField>(`${BASE}/${templateId}/fields`, { method: "POST", body: JSON.stringify({ ...data, section_id: sectionId }) });
}

export function updateVisitTemplateField(fieldId: string, patch: VisitTemplateFieldPayload) {
  return api<VisitTemplateField>(`/visit-template-fields/${fieldId}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export function deleteVisitTemplateField(fieldId: string) {
  return api<{ ok: boolean }>(`/visit-template-fields/${fieldId}`, { method: "DELETE" });
}

export function reorderVisitTemplateFields(templateId: string, fields: { field_id: string; sort_order: number }[]) {
  return api<VisitTemplateField[]>(`${BASE}/${templateId}/fields/reorder`, { method: "POST", body: JSON.stringify({ fields }) });
}
