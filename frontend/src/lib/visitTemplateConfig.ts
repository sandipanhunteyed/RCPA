import type { RetailerVisitDetail } from "@/types/retailerVisit";
import type { VisitSectionKey, VisitTemplateDetail, VisitTemplateField, VisitTemplateSection } from "@/types/visitTemplate";

/** Which configured field_key values map to a real Phase 3 typed column for each section.
 * Anything configured outside this list is still rendered, but persisted through custom_values
 * only -- never invents a payload shape the backend doesn't support. */
export const SECTION_TYPED_KEYS: Record<VisitSectionKey, string[]> = {
  visit_context: ["visit_date", "retailer_id", "territory_id", "beat_id", "mr_user_id", "contact_person", "visit_purpose"],
  product_observation: [
    "product_id",
    "stock_available",
    "current_stock_qty",
    "monthly_sale_qty",
    "purchase_qty",
    "retailer_order_qty",
    "estimated_prescription_count",
    "mrp",
    "ptr",
    "pts",
    "scheme",
    "availability_status",
    "observation",
  ],
  competitor_observation: [
    "mapped_product_id",
    "competitor_product_id",
    "competitor_company_id",
    "brand_name",
    "pack",
    "strength",
    "mrp",
    "ptr",
    "pts",
    "stock_qty",
    "monthly_sale_qty",
    "estimated_prescription_count",
    "scheme",
    "remarks",
  ],
  doctor_references: ["doctor_id", "practice_location_id", "relationship_type", "retailer_feedback", "remarks"],
  prescription_observation: ["doctor_id", "practice_location_id", "product_id", "competitor_product_id", "estimated_prescription_count", "period_type", "confidence_level", "source", "remarks"],
  visit_outcome: ["visit_purpose", "contact_person", "remarks", "location_exception_reason"],
  attachments: [],
};

/** field_key values that are structural identity for their section -- always rendered and
 * always required, regardless of what the template configures (or omits). */
export const SECTION_CORE_KEYS: Record<VisitSectionKey, string[]> = {
  visit_context: ["visit_date", "retailer_id", "territory_id", "beat_id", "mr_user_id"],
  product_observation: ["product_id"],
  competitor_observation: [],
  doctor_references: ["doctor_id"],
  prescription_observation: ["doctor_id"],
  visit_outcome: [],
  attachments: [],
};

const DEFAULT_LABELS: Record<string, string> = {
  visit_date: "Visit Date",
  retailer_id: "Retailer",
  territory_id: "Territory",
  beat_id: "Beat",
  mr_user_id: "MR",
  product_id: "Product",
  doctor_id: "Doctor",
  practice_location_id: "Practice Location",
  competitor_product_id: "Competitor Product",
  brand_name: "Brand Name",
};

function fallbackField(sectionId: string, key: string, order: number): VisitTemplateField {
  return {
    id: `core:${key}`,
    section_id: sectionId,
    field_key: key,
    label: DEFAULT_LABELS[key] ?? key,
    placeholder: null,
    help_text: null,
    field_type: "text",
    required: true,
    visible: true,
    readonly: false,
    default_value: null,
    sort_order: order,
    validation_json: null,
    options_source: "static",
    options_json: null,
    created_at: "",
    updated_at: "",
  };
}

export function orderedSections(template: VisitTemplateDetail | null | undefined): VisitTemplateSection[] {
  if (!template) return [];
  return [...template.sections].filter((section) => section.is_enabled).sort((a, b) => a.sort_order - b.sort_order);
}

export function sectionByKey(template: VisitTemplateDetail | null | undefined, key: VisitSectionKey): VisitTemplateSection | undefined {
  return template?.sections.find((section) => section.section_key === key);
}

/** Core identity fields first (always visible/required), then configured business fields
 * ordered by sort_order. Unknown field_key values pass through untouched -- the caller is
 * responsible for routing them to custom_values, never crashing on them. */
export function effectiveFields(section: VisitTemplateSection | undefined): VisitTemplateField[] {
  if (!section) return [];
  const coreKeys = SECTION_CORE_KEYS[section.section_key] ?? [];
  const byKey = new Map(section.fields.map((field) => [field.field_key, field]));
  const merged: VisitTemplateField[] = coreKeys.map((key, index) => {
    const existing = byKey.get(key);
    return existing ? { ...existing, required: true, visible: true } : fallbackField(section.id, key, index);
  });
  const business = section.fields.filter((field) => !coreKeys.includes(field.field_key) && field.visible).sort((a, b) => a.sort_order - b.sort_order);
  return [...merged, ...business];
}

export function isTypedKey(sectionKey: VisitSectionKey, fieldKey: string): boolean {
  return SECTION_TYPED_KEYS[sectionKey]?.includes(fieldKey) ?? false;
}

/** Splits a flat {field_key: value} map into the typed-column payload and the custom_values
 * payload for a row, based on which keys this section recognizes as real columns. */
export function splitFieldValues(sectionKey: VisitSectionKey, values: Record<string, unknown>): { typed: Record<string, unknown>; custom: Record<string, unknown> } {
  const typed: Record<string, unknown> = {};
  const custom: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (isTypedKey(sectionKey, key)) typed[key] = value;
    else custom[key] = value;
  }
  return { typed, custom };
}

export type SubmissionRequirement = { key: string; label: string; met: boolean };

export function computeSubmissionRequirements(template: VisitTemplateDetail, visit: RetailerVisitDetail): SubmissionRequirement[] {
  const requirements: SubmissionRequirement[] = [];
  if (template.checkin_required) requirements.push({ key: "checkin", label: "Check-in completed", met: Boolean(visit.check_in_at) });
  if (template.checkout_required) requirements.push({ key: "checkout", label: "Check-out completed", met: Boolean(visit.check_out_at) });
  if (template.require_product) requirements.push({ key: "product", label: "At least one product observation", met: visit.products.length > 0 });
  if (template.require_doctor_reference) requirements.push({ key: "doctor", label: "At least one doctor reference", met: visit.doctor_references.length > 0 });
  if (template.require_prescription) requirements.push({ key: "prescription", label: "At least one prescription observation", met: visit.prescriptions.length > 0 });
  const trimmedRemarks = Boolean((visit.remarks ?? "").trim());
  if (template.require_visit_outcome) requirements.push({ key: "outcome", label: "Visit outcome remarks", met: trimmedRemarks });

  const hasAnyObservation = visit.products.length > 0 || visit.competitors.length > 0 || visit.doctor_references.length > 0 || visit.prescriptions.length > 0;
  requirements.push({ key: "content", label: "At least one observation or a visit outcome remark", met: hasAnyObservation || trimmedRemarks });
  requirements.push({ key: "status", label: "Visit is not cancelled or already submitted", met: visit.status !== "cancelled" && visit.status !== "submitted" });
  return requirements;
}

export function roleCanSeeAction(roleVisibility: Record<string, string[]> | undefined, action: string, roleCode: string | undefined): boolean {
  if (!roleVisibility || !roleCode) return true;
  const allowed = roleVisibility[action];
  if (!allowed) return true;
  return allowed.includes(roleCode);
}

/** The workspace is read-only whenever the visit's lifecycle status locks it (submitted /
 * cancelled), the actor has no backend edit right (not the owner, not admin), or the template's
 * role-visibility configuration additionally restricts it -- the stricter of RBAC and template
 * config always wins. */
export function computeReadOnly(params: { statusLocksEdit: boolean; backendAllowsEdit: boolean; roleAllowsEdit: boolean }): boolean {
  return params.statusLocksEdit || !params.backendAllowsEdit || !params.roleAllowsEdit;
}

export function shouldAutoStart(template: VisitTemplateDetail, visitStatusAfterCheckIn: string): boolean {
  return Boolean(template.auto_start_after_checkin) && visitStatusAfterCheckIn === "checked_in";
}

/** Per-section completion state shown in the workspace's progress nav. Four states, each
 * grounded in real data rather than fabricated for appearances:
 *  - "complete": the section has content (a row, or outcome remarks).
 *  - "required": empty, and the template requires it before submission -- always wins over
 *    in_progress/not_started so a blocking gap is never masked.
 *  - "in_progress": empty and optional, but the visit has actively begun (checked in or
 *    further) -- the user is mid-visit and simply hasn't touched this section yet.
 *  - "not_started": empty and optional, and the visit hasn't begun yet (still draft) or has
 *    already ended (submitted/cancelled) without this section ever being filled in.
 * visit_context is always complete -- its fields are set at creation and enforced server-side. */
export type SectionStatus = "complete" | "required" | "in_progress" | "not_started";

function emptySectionStatus(required: boolean, visit: RetailerVisitDetail): SectionStatus {
  if (required) return "required";
  const activelyOngoing = visit.status === "checked_in" || visit.status === "in_progress";
  return activelyOngoing ? "in_progress" : "not_started";
}

export function computeSectionStatus(template: VisitTemplateDetail, visit: RetailerVisitDetail, sectionKey: VisitSectionKey): SectionStatus {
  switch (sectionKey) {
    case "visit_context":
      return "complete";
    case "product_observation":
      return visit.products.length > 0 ? "complete" : emptySectionStatus(template.require_product, visit);
    case "competitor_observation":
      return visit.competitors.length > 0 ? "complete" : emptySectionStatus(false, visit);
    case "doctor_references":
      return visit.doctor_references.length > 0 ? "complete" : emptySectionStatus(template.require_doctor_reference, visit);
    case "prescription_observation":
      return visit.prescriptions.length > 0 ? "complete" : emptySectionStatus(template.require_prescription, visit);
    case "visit_outcome": {
      const filled = Boolean((visit.remarks ?? "").trim());
      return filled ? "complete" : emptySectionStatus(template.require_visit_outcome, visit);
    }
    default:
      return "not_started";
  }
}
