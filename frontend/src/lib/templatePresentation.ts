import type { MasterRecord } from "@/types/master";
import type { OptionsSource, TemplateField } from "@/types/template";

type OptionLike = Pick<MasterRecord, "name"> & Partial<Pick<MasterRecord, "id" | "area" | "city" | "pincode">>;

export const TEMPLATE_SECTIONS = ["Retail Outlet", "Competitor Pricing", "New Doctor", "Hospital / Clinic", "Remarks", "Survey"] as const;

export const OPTION_SOURCE_LABELS: Record<OptionsSource, string> = {
  static: "Manual options",
  retailer_master: "Retailer Master",
  competitor_master: "Competitor Master",
  doctor_master: "Doctor Master",
  hospital_master: "Hospital / Clinic Master",
  speciality_master: "Speciality Master",
  degree_master: "Degree Master",
  territory_master: "Area / Territory Master"
};

export const AUTO_MAPPING_LABELS: Record<string, string> = {
  "": "No automatic master update",
  "retailer.name": "Auto updates Retailer Name",
  "retailer.phone": "Auto updates Retailer Phone",
  "territory.area": "Uses Area / Territory Master",
  "competitor.1.name": "Uses Competitor 1 Master",
  "competitor.1.mrp": "Auto fills Competitor 1 MRP",
  "competitor.2.name": "Uses Competitor 2 Master",
  "competitor.2.mrp": "Auto fills Competitor 2 MRP",
  "competitor.3.name": "Uses Competitor 3 Master",
  "competitor.3.mrp": "Auto fills Competitor 3 MRP",
  "doctor.name": "Auto updates Doctor Name",
  "doctor.code": "Auto fills Doctor Code",
  "doctor.phone": "Auto fills Doctor Phone",
  "doctor.speciality": "Uses Speciality Master",
  "doctor.degree": "Uses Degree Master",
  "hospital.name": "Uses Hospital / Clinic Master"
};

export function resolveTemplateSection(field: TemplateField) {
  if (field.section && TEMPLATE_SECTIONS.includes(field.section as (typeof TEMPLATE_SECTIONS)[number])) {
    return field.section;
  }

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
  if (mapping.startsWith("retailer.")) return "retailer_master";
  if (mapping.startsWith("competitor.")) return "competitor_master";
  if (mapping === "doctor.name") return "doctor_master";
  if (mapping === "doctor.speciality") return "speciality_master";
  if (mapping === "doctor.degree") return "degree_master";
  if (mapping.startsWith("hospital.")) return "hospital_master";
  if (mapping.startsWith("territory.")) return "territory_master";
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

  return Object.fromEntries(
    Object.entries(groups).sort(([a], [b]) => {
      const left = TEMPLATE_SECTIONS.indexOf(a as (typeof TEMPLATE_SECTIONS)[number]);
      const right = TEMPLATE_SECTIONS.indexOf(b as (typeof TEMPLATE_SECTIONS)[number]);
      return (left === -1 ? 999 : left) - (right === -1 ? 999 : right);
    })
  );
}

export function getMasterOptionValue(source: OptionsSource, option: OptionLike) {
  if (source === "territory_master") {
    return String(option.area ?? option.name ?? "");
  }
  return String(option.name ?? "");
}

export function getMasterOptionLabel(source: OptionsSource, option: OptionLike) {
  if (source === "territory_master") {
    const area = String(option.area ?? option.name ?? "").trim();
    const city = String(option.city ?? "").trim();
    const pincode = String(option.pincode ?? "").trim();
    const locality = [area, city].filter(Boolean).join(", ");
    return [locality || area || String(option.name ?? ""), pincode ? `- ${pincode}` : ""].filter(Boolean).join(" ").trim();
  }
  return String(option.name ?? "");
}

export function getFieldSummary(field: TemplateField) {
  const source = resolveFieldOptionsSource(field);
  return {
    section: resolveTemplateSection(field),
    sourceLabel: OPTION_SOURCE_LABELS[source] ?? "Manual options",
    mappingLabel: AUTO_MAPPING_LABELS[field.auto_master_mapping ?? ""] ?? field.auto_master_mapping ?? "No automatic master update"
  };
}
