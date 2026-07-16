import { buildMasterOption, getMasterSourceKeys, getMasterSourceLabel, getMasterSourceSections, MASTER_SOURCE_REGISTRY } from "@/lib/masterSourceRegistry";
import type { OptionsSource, TemplateField } from "@/types/template";

export const TEMPLATE_SECTIONS = [...getMasterSourceSections()];

export const OPTION_SOURCE_LABELS: Record<OptionsSource, string> = Object.fromEntries(
  getMasterSourceKeys().map((source) => [source, getMasterSourceLabel(source)])
) as Record<OptionsSource, string>;

export const AUTO_MAPPING_LABELS: Record<string, string> = Object.values(MASTER_SOURCE_REGISTRY).reduce<Record<string, string>>((acc, source) => {
  source.autofillMappings.forEach((mapping) => {
    acc[mapping.key] = mapping.label;
  });
  return acc;
}, { "": "No automatic master update" });

function normalizeText(value?: string | null) {
  return String(value ?? "").trim();
}

export function normalizeSectionName(section: string, existingSections: string[] = []) {
  const trimmed = normalizeText(section);
  if (!trimmed) return "";
  const matched = existingSections.find((item) => item.trim().toLowerCase() === trimmed.toLowerCase());
  return matched ?? trimmed.replace(/\s+/g, " ");
}

export function getAvailableSections(fields: TemplateField[] = []) {
  const defaults = [...TEMPLATE_SECTIONS];
  const dynamic = Array.from(
    new Set(
      fields
        .map((field) => normalizeText(field.section))
        .filter(Boolean)
        .map((section) => normalizeSectionName(section, defaults))
        .filter((section) => !defaults.some((item) => item.toLowerCase() === section.toLowerCase()))
    )
  ).sort((left, right) => left.localeCompare(right));
  return [...defaults, ...dynamic];
}

export function resolveTemplateSection(field: TemplateField) {
  const explicit = normalizeText(field.section);
  if (explicit) return normalizeSectionName(explicit, TEMPLATE_SECTIONS);

  const text = `${field.section ?? ""} ${field.field_key} ${field.label}`.toLowerCase();
  if (text.includes("retail") || text.includes("area") || text.includes("territory")) return "Retail Outlet";
  if (text.includes("competitor") || text.includes("mrp") || text.includes("price")) return "Competitor Pricing";
  if (text.includes("doctor") || text.includes("dr") || text.includes("speciality") || text.includes("degree")) return "New Doctor";
  if (text.includes("hospital") || text.includes("clinic")) return "Hospital / Clinic";
  if (text.includes("remark") || text.includes("note")) return "Remarks";
  return "Survey";
}

export function resolveFieldOptionsSource(field: TemplateField): OptionsSource {
  if (field.options_source !== "static") return field.options_source;
  const mapping = (field.auto_master_mapping ?? "").toLowerCase();
  if (mapping.startsWith("product.")) return "product_master";
  if (mapping.startsWith("retailer.")) return "retailer_master";
  if (mapping.startsWith("competitor.")) return "competitor_master";
  if (mapping.startsWith("doctor.")) {
    if (mapping in { "doctor.speciality": true, "doctor.speciality_id": true }) return "speciality_master";
    if (mapping in { "doctor.degree": true, "doctor.degree_id": true }) return "degree_master";
    if (mapping in { "doctor.hospital": true, "doctor.hospital_id": true }) return "hospital_master";
    if (mapping in { "doctor.territory": true, "doctor.territory_id": true }) return "territory_master";
    return "doctor_master";
  }
  if (mapping.startsWith("hospital.")) return "hospital_master";
  if (mapping.startsWith("territory.")) return "territory_master";
  if (mapping.startsWith("company.")) return "company_master";
  if (mapping.startsWith("role.")) return "role_master";
  if (mapping.startsWith("employee.")) return "employee_master";
  if (mapping.startsWith("division.")) return "division_master";
  if (mapping.startsWith("designation.")) return "designation_master";
  if (mapping.startsWith("zone.")) return "zone_master";
  if (mapping.startsWith("region.")) return "region_master";
  return field.options_source;
}

export function sortTemplateFields(fields: TemplateField[]) {
  return [...fields].sort((a, b) => a.sort_order - b.sort_order);
}

export function groupTemplateFields(fields: TemplateField[]) {
  const groups = sortTemplateFields(fields).reduce<Record<string, TemplateField[]>>((acc, field) => {
    const section = resolveTemplateSection(field);
    acc[section] = [...(acc[section] ?? []), field];
    return acc;
  }, {});

  const orderedSections = getAvailableSections(fields);
  return Object.fromEntries(
    Object.entries(groups).sort(([left], [right]) => orderedSections.indexOf(left) - orderedSections.indexOf(right))
  );
}

export function getMasterOptionValue(source: OptionsSource, option: Record<string, unknown>) {
  return buildMasterOption(source, option as never).value;
}

export function getMasterOptionLabel(source: OptionsSource, option: Record<string, unknown>) {
  return buildMasterOption(source, option as never).label;
}

export function getFieldSummary(field: TemplateField) {
  const source = resolveFieldOptionsSource(field);
  const sourceConfig = MASTER_SOURCE_REGISTRY[source];
  return {
    section: resolveTemplateSection(field),
    sourceLabel: sourceConfig?.displayLabel ?? "Manual Options",
    mappingLabel: AUTO_MAPPING_LABELS[field.auto_master_mapping ?? ""] ?? field.auto_master_mapping ?? "No automatic master update",
    savedValueLabel: sourceConfig?.savedValueLabel ?? "Manual option label",
    displayValueLabel: sourceConfig?.displayValueLabel ?? "Option label",
    secondaryDisplayLabel: sourceConfig?.secondaryDisplayLabel ?? "Optional helper text",
  };
}
