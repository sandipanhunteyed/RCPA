import type { VisitFieldType, VisitSectionKey } from "@/types/visitTemplate";

export type VisitFieldPreset = {
  /** Matches VisitTemplateField.field_key when the field exists. */
  key: string;
  label: string;
  fieldType: VisitFieldType;
  /** Structural identity fields the runtime workspace always renders itself (see
   * SECTION_CORE_KEYS in visitTemplateConfig.ts / the section components' own IDENTITY_KEYS) --
   * shown as always-on and disabled rather than a real toggle, since there is nothing to
   * create or delete for them. Only non-locked presets correspond to real, configurable
   * VisitTemplateField rows. */
  locked?: boolean;
};

/** The "Recommended Fields" business-language checklist admins see instead of a blank
 * "Add Field" screen. Every non-locked entry maps 1:1 to a real, optional VisitTemplateField
 * that gets created/deleted through the existing field endpoints when toggled. */
export const RECOMMENDED_FIELDS: Partial<Record<VisitSectionKey, VisitFieldPreset[]>> = {
  product_observation: [
    { key: "product_id", label: "Product", fieldType: "select", locked: true },
    { key: "stock_available", label: "Stock", fieldType: "checkbox" },
    { key: "monthly_sale_qty", label: "Sales", fieldType: "number" },
    { key: "purchase_qty", label: "Purchase", fieldType: "number" },
    { key: "retailer_order_qty", label: "Retailer Order", fieldType: "number" },
    { key: "mrp", label: "MRP", fieldType: "currency" },
    { key: "ptr", label: "PTR", fieldType: "currency" },
    { key: "pts", label: "PTS", fieldType: "currency" },
    { key: "scheme", label: "Scheme", fieldType: "text" },
    { key: "availability_status", label: "Availability", fieldType: "text" },
    { key: "observation", label: "Remarks", fieldType: "textarea" },
  ],
  doctor_references: [
    { key: "doctor_id", label: "Doctor", fieldType: "select", locked: true },
    { key: "practice_location_id", label: "Practice Location", fieldType: "select" },
    { key: "retailer_feedback", label: "Feedback", fieldType: "textarea" },
    { key: "remarks", label: "Remarks", fieldType: "textarea" },
  ],
  competitor_observation: [
    { key: "competitor_company_id", label: "Company", fieldType: "select", locked: true },
    { key: "brand_name", label: "Brand", fieldType: "text", locked: true },
    { key: "pack", label: "Pack", fieldType: "text" },
    { key: "strength", label: "Strength", fieldType: "text" },
    { key: "stock_qty", label: "Stock", fieldType: "number" },
    { key: "monthly_sale_qty", label: "Sales", fieldType: "number" },
    { key: "mrp", label: "MRP", fieldType: "currency" },
    { key: "ptr", label: "PTR", fieldType: "currency" },
    { key: "pts", label: "PTS", fieldType: "currency" },
    { key: "remarks", label: "Remarks", fieldType: "textarea" },
  ],
  prescription_observation: [
    { key: "doctor_id", label: "Doctor", fieldType: "select", locked: true },
    { key: "product_id", label: "Product", fieldType: "select", locked: true },
    { key: "competitor_product_id", label: "Competitor Product", fieldType: "select", locked: true },
    { key: "estimated_prescription_count", label: "Prescription Count", fieldType: "number", locked: true },
    { key: "period_type", label: "Period", fieldType: "select", locked: true },
    { key: "confidence_level", label: "Confidence", fieldType: "select", locked: true },
    { key: "remarks", label: "Remarks", fieldType: "textarea" },
  ],
};

export function recommendedFieldsFor(sectionKey: VisitSectionKey): VisitFieldPreset[] {
  return RECOMMENDED_FIELDS[sectionKey] ?? [];
}
