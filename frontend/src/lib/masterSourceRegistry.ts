import type { MasterRecord } from "@/types/master";
import type { OptionsSource } from "@/types/template";

export type MasterOption = {
  value: string;
  label: string;
  secondaryLabel?: string;
  raw: MasterRecord;
};

export type MasterSourceConfig = {
  key: OptionsSource;
  displayLabel: string;
  apiEndpoint?: string;
  allowedFieldTypes: string[];
  savedValueLabel: string;
  displayValueLabel: string;
  secondaryDisplayLabel?: string;
  autofillMappings: Array<{ key: string; label: string }>;
  buildOption: (raw: MasterRecord) => MasterOption;
};

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function joinSecondary(parts: Array<unknown>) {
  const values = parts.map(clean).filter(Boolean);
  return values.length ? values.join(" | ") : undefined;
}

function optionValue(raw: MasterRecord, fallback: unknown) {
  return clean(raw.id) || clean(fallback);
}

function buildNameOption(raw: MasterRecord, secondary?: Array<unknown>, fallback?: unknown): MasterOption {
  return {
    value: optionValue(raw, fallback ?? raw.name),
    label: clean(raw.name) || clean(fallback) || "Unnamed",
    secondaryLabel: joinSecondary(secondary ?? []),
    raw,
  };
}

function buildTerritoryOption(raw: MasterRecord): MasterOption {
  const territoryName = clean(raw.name) || clean(raw.area) || clean(raw.territory_name) || "Unnamed territory";
  return {
    value: optionValue(raw, territoryName),
    label: territoryName,
    secondaryLabel: joinSecondary([raw.area, raw.city, raw.pincode, raw.zone_name || raw.zone, raw.region_name || raw.region]),
    raw,
  };
}

function buildDoctorOption(raw: MasterRecord): MasterOption {
  return {
    value: optionValue(raw, raw.doctor_code || raw.name),
    label: clean(raw.name) || "Unnamed doctor",
    secondaryLabel: joinSecondary([raw.doctor_code, raw.phone]),
    raw,
  };
}

function buildPracticeLocationOption(raw: MasterRecord): MasterOption {
  const label = clean(raw.clinic_name) || clean(raw.location_type) || "Unnamed location";
  return {
    value: optionValue(raw, label),
    label,
    secondaryLabel: joinSecondary([raw.location_type, raw.city]),
    raw,
  };
}

function buildEmployeeOption(raw: MasterRecord): MasterOption {
  const label = clean(raw.name) || clean(raw.full_name) || "Unnamed employee";
  return {
    value: optionValue(raw, raw.employee_code || label),
    label,
    secondaryLabel: joinSecondary([raw.employee_code, raw.designation_name || raw.designation, raw.role_name || raw.role]),
    raw,
  };
}

export const MASTER_SOURCE_REGISTRY: Record<OptionsSource, MasterSourceConfig> = {
  static: {
    key: "static",
    displayLabel: "Manual Options",
    allowedFieldTypes: ["dropdown", "multi_select", "text"],
    savedValueLabel: "Manual option label",
    displayValueLabel: "Option label",
    secondaryDisplayLabel: "Optional helper text",
    autofillMappings: [{ key: "", label: "No automatic master update" }],
    buildOption: (raw) => buildNameOption(raw),
  },
  product_master: {
    key: "product_master",
    displayLabel: "Product Master",
    apiEndpoint: "/products",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Product ID",
    displayValueLabel: "Product name",
    secondaryDisplayLabel: "Product code / brand",
    autofillMappings: [{ key: "", label: "No automatic master update" }],
    buildOption: (raw) => buildNameOption(raw, [raw.sku, raw.brand], raw.sku),
  },
  retailer_master: {
    key: "retailer_master",
    displayLabel: "Retailer Master",
    apiEndpoint: "/retailers",
    allowedFieldTypes: ["dropdown", "text", "phone"],
    savedValueLabel: "Retailer ID",
    displayValueLabel: "Retailer name",
    secondaryDisplayLabel: "Phone / territory",
    autofillMappings: [
      { key: "", label: "No automatic master update" },
      { key: "retailer.id", label: "Store selected Retailer" },
      { key: "retailer.name", label: "Auto updates Retailer Name" },
      { key: "retailer.phone", label: "Auto updates Retailer Phone" },
      { key: "retailer.area", label: "Auto fills Retailer Area" },
      { key: "retailer.territory_id", label: "Stores Retailer Territory" },
      { key: "retailer.address", label: "Auto fills Retailer Address" },
    ],
    buildOption: (raw) => buildNameOption(raw, [raw.phone, raw.area || raw.territory_name || raw.city], raw.retailer_code || raw.name),
  },
  competitor_master: {
    key: "competitor_master",
    displayLabel: "Competitor Master",
    apiEndpoint: "/competitors",
    allowedFieldTypes: ["dropdown", "text", "currency"],
    savedValueLabel: "Competitor ID",
    displayValueLabel: "Competitor name",
    secondaryDisplayLabel: "MRP / product",
    autofillMappings: [
      { key: "", label: "No automatic master update" },
      { key: "competitor.id", label: "Store selected Competitor" },
      { key: "competitor.name", label: "Use Competitor Name" },
      { key: "competitor.mrp", label: "Use Competitor MRP" },
      { key: "competitor.1.name", label: "Uses Competitor 1 Master" },
      { key: "competitor.1.mrp", label: "Auto fills Competitor 1 MRP" },
      { key: "competitor.2.name", label: "Uses Competitor 2 Master" },
      { key: "competitor.2.mrp", label: "Auto fills Competitor 2 MRP" },
      { key: "competitor.3.name", label: "Uses Competitor 3 Master" },
      { key: "competitor.3.mrp", label: "Auto fills Competitor 3 MRP" },
    ],
    buildOption: (raw) => buildNameOption(raw, [raw.mrp, raw.product_name || raw.product || raw.category], raw.competitor_code || raw.name),
  },
  doctor_master: {
    key: "doctor_master",
    displayLabel: "Doctor Master",
    apiEndpoint: "/doctors",
    allowedFieldTypes: ["dropdown", "text", "phone"],
    savedValueLabel: "Doctor ID",
    displayValueLabel: "Doctor name",
    secondaryDisplayLabel: "Doctor code / phone",
    autofillMappings: [
      { key: "", label: "No automatic master update" },
      { key: "doctor.id", label: "Stores selected Doctor" },
      { key: "doctor.name", label: "Auto updates Doctor Name" },
      { key: "doctor.code", label: "Auto fills Doctor Code" },
      { key: "doctor.phone", label: "Auto fills Doctor Phone" },
      { key: "doctor.alternate_phone", label: "Auto fills Alternate Doctor Phone" },
      { key: "doctor.speciality", label: "Uses Speciality Master" },
      { key: "doctor.speciality_id", label: "Stores Doctor Speciality" },
      { key: "doctor.degree", label: "Uses Degree Master" },
      { key: "doctor.degree_id", label: "Stores Doctor Degree" },
      { key: "doctor.hospital", label: "Uses Hospital / Clinic Master" },
      { key: "doctor.hospital_id", label: "Stores Doctor Hospital / Clinic" },
      { key: "doctor.territory", label: "Uses Area / Territory Master" },
      { key: "doctor.territory_id", label: "Stores Doctor Territory" },
      { key: "doctor.city", label: "Auto fills Doctor City" },
      { key: "doctor.district", label: "Auto fills Doctor District" },
      { key: "doctor.state", label: "Auto fills Doctor State" },
      { key: "doctor.pincode", label: "Auto fills Doctor Pincode" },
      { key: "doctor.address", label: "Auto fills Doctor Address" },
    ],
    buildOption: buildDoctorOption,
  },
  hospital_master: {
    key: "hospital_master",
    displayLabel: "Hospital / Clinic Master",
    apiEndpoint: "/hospitals",
    allowedFieldTypes: ["dropdown", "text", "phone"],
    savedValueLabel: "Hospital ID",
    displayValueLabel: "Hospital / Clinic name",
    secondaryDisplayLabel: "Phone / city",
    autofillMappings: [
      { key: "", label: "No automatic master update" },
      { key: "hospital.id", label: "Stores selected Hospital / Clinic" },
      { key: "hospital.name", label: "Uses Hospital / Clinic Master" },
      { key: "hospital.phone", label: "Auto fills Hospital Phone" },
      { key: "hospital.address", label: "Auto fills Hospital Address" },
      { key: "hospital.city", label: "Auto fills Hospital City" },
      { key: "hospital.pincode", label: "Auto fills Hospital Pincode" },
    ],
    buildOption: (raw) => buildNameOption(raw, [raw.phone, raw.city || raw.area], raw.hospital_code || raw.name),
  },
  territory_master: {
    key: "territory_master",
    displayLabel: "Area / Territory Master",
    apiEndpoint: "/territories",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Territory ID",
    displayValueLabel: "Area / territory name",
    secondaryDisplayLabel: "City / pincode / zone",
    autofillMappings: [
      { key: "", label: "No automatic master update" },
      { key: "territory.id", label: "Stores selected Territory" },
      { key: "territory.area", label: "Uses Area / Territory Master" },
      { key: "territory.beat", label: "Auto fills Beat" },
      { key: "territory.city", label: "Auto fills Territory City" },
      { key: "territory.district", label: "Auto fills Territory District" },
      { key: "territory.state", label: "Auto fills Territory State" },
      { key: "territory.pincode", label: "Auto fills Territory Pincode" },
      { key: "territory.zone", label: "Auto fills Territory Zone" },
      { key: "territory.region", label: "Auto fills Territory Region" },
    ],
    buildOption: buildTerritoryOption,
  },
  speciality_master: {
    key: "speciality_master",
    displayLabel: "Speciality Master",
    apiEndpoint: "/specialities",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Speciality ID",
    displayValueLabel: "Speciality name",
    secondaryDisplayLabel: "Code / description",
    autofillMappings: [
      { key: "", label: "No automatic master update" },
      { key: "doctor.speciality", label: "Uses Speciality Master" },
    ],
    buildOption: (raw) => buildNameOption(raw, [raw.code, raw.description], raw.code || raw.name),
  },
  degree_master: {
    key: "degree_master",
    displayLabel: "Degree Master",
    apiEndpoint: "/degrees",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Degree ID",
    displayValueLabel: "Degree name",
    secondaryDisplayLabel: "Code / short name",
    autofillMappings: [
      { key: "", label: "No automatic master update" },
      { key: "doctor.degree", label: "Uses Degree Master" },
    ],
    buildOption: (raw) => buildNameOption(raw, [raw.code, raw.short_name], raw.code || raw.name),
  },
  company_master: {
    key: "company_master",
    displayLabel: "Company Master",
    apiEndpoint: "/companies",
    allowedFieldTypes: ["dropdown", "text", "phone", "email"],
    savedValueLabel: "Company ID",
    displayValueLabel: "Company name",
    secondaryDisplayLabel: "Code / contact",
    autofillMappings: [{ key: "", label: "No automatic master update" }],
    buildOption: (raw) => buildNameOption(raw, [raw.code, raw.phone || raw.email], raw.code || raw.name),
  },
  role_master: {
    key: "role_master",
    displayLabel: "Role Master",
    apiEndpoint: "/roles",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Role ID",
    displayValueLabel: "Role name",
    secondaryDisplayLabel: "Role code",
    autofillMappings: [{ key: "", label: "No automatic master update" }],
    buildOption: (raw) => buildNameOption(raw, [raw.code], raw.code || raw.name),
  },
  employee_master: {
    key: "employee_master",
    displayLabel: "Employee Master",
    apiEndpoint: "/employees",
    allowedFieldTypes: ["dropdown", "text", "phone", "email"],
    savedValueLabel: "Employee ID",
    displayValueLabel: "Employee name",
    secondaryDisplayLabel: "Employee code / designation",
    autofillMappings: [
      { key: "", label: "No automatic master update" },
      { key: "employee.id", label: "Stores selected Employee" },
      { key: "employee.name", label: "Auto fills Employee Name" },
      { key: "employee.employee_code", label: "Auto fills Employee Code" },
      { key: "employee.phone", label: "Auto fills Employee Phone" },
      { key: "employee.role", label: "Auto fills Employee Role" },
      { key: "employee.designation", label: "Auto fills Employee Designation" },
      { key: "employee.division", label: "Auto fills Employee Division" },
      { key: "employee.manager", label: "Auto fills Employee Manager" },
      { key: "employee.territory", label: "Auto fills Employee Territory" },
    ],
    buildOption: buildEmployeeOption,
  },
  division_master: {
    key: "division_master",
    displayLabel: "Division Master",
    apiEndpoint: "/divisions",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Division ID",
    displayValueLabel: "Division name",
    secondaryDisplayLabel: "Code / description",
    autofillMappings: [{ key: "", label: "No automatic master update" }],
    buildOption: (raw) => buildNameOption(raw, [raw.code, raw.description], raw.code || raw.name),
  },
  designation_master: {
    key: "designation_master",
    displayLabel: "Designation Master",
    apiEndpoint: "/designations",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Designation ID",
    displayValueLabel: "Designation name",
    secondaryDisplayLabel: "Code / description",
    autofillMappings: [{ key: "", label: "No automatic master update" }],
    buildOption: (raw) => buildNameOption(raw, [raw.code, raw.description], raw.code || raw.name),
  },
  zone_master: {
    key: "zone_master",
    displayLabel: "Zone Master",
    apiEndpoint: "/zones",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Zone ID",
    displayValueLabel: "Zone name",
    secondaryDisplayLabel: "Code / description",
    autofillMappings: [{ key: "", label: "No automatic master update" }],
    buildOption: (raw) => buildNameOption(raw, [raw.code, raw.description], raw.code || raw.name),
  },
  region_master: {
    key: "region_master",
    displayLabel: "Region Master",
    apiEndpoint: "/regions",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Region ID",
    displayValueLabel: "Region name",
    secondaryDisplayLabel: "Zone / description",
    autofillMappings: [{ key: "", label: "No automatic master update" }],
    buildOption: (raw) => buildNameOption(raw, [raw.zone_name || raw.zone, raw.description], raw.code || raw.name),
  },
  beat_master: {
    key: "beat_master",
    displayLabel: "Beat Master",
    apiEndpoint: "/beats",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Beat ID",
    displayValueLabel: "Beat name",
    secondaryDisplayLabel: "Code / territory",
    autofillMappings: [{ key: "", label: "No automatic master update" }],
    buildOption: (raw) => buildNameOption(raw, [raw.code, raw.territory_name || raw.territory], raw.code || raw.name),
  },
  practice_location_master: {
    key: "practice_location_master",
    displayLabel: "Doctor Practice Location",
    apiEndpoint: "/doctor-practice-locations",
    allowedFieldTypes: ["dropdown", "text"],
    savedValueLabel: "Practice Location ID",
    displayValueLabel: "Clinic / location name",
    secondaryDisplayLabel: "Location type / city",
    autofillMappings: [{ key: "", label: "No automatic master update" }],
    buildOption: buildPracticeLocationOption,
  },
};

export const MASTER_SOURCE_KEYS = Object.keys(MASTER_SOURCE_REGISTRY) as OptionsSource[];

export function getMasterSourceConfig(source: OptionsSource) {
  return MASTER_SOURCE_REGISTRY[source];
}

export function getMasterSourceLabel(source: OptionsSource) {
  return MASTER_SOURCE_REGISTRY[source]?.displayLabel ?? "Manual Options";
}

export function buildMasterOption(source: OptionsSource, raw: MasterRecord): MasterOption {
  return MASTER_SOURCE_REGISTRY[source]?.buildOption(raw) ?? buildNameOption(raw);
}

export function dedupeMasterOptions(options: MasterOption[], source: OptionsSource) {
  const seen = new Map<string, MasterOption>();
  for (const option of options) {
    const byValue = `${source}:${option.value}`.toLowerCase();
    const fallback = `${source}:${option.label}`.toLowerCase();
    const key = option.value ? byValue : fallback;
    if (!seen.has(key)) {
      seen.set(key, option);
    }
  }
  return Array.from(seen.values());
}

export function getMasterAutofillMappings(source?: OptionsSource) {
  if (!source) return [{ key: "", label: "No automatic master update" }];
  return MASTER_SOURCE_REGISTRY[source]?.autofillMappings ?? [{ key: "", label: "No automatic master update" }];
}

export function getMasterSourceSections() {
  return ["Retail Outlet", "Competitor Pricing", "New Doctor", "Hospital / Clinic", "Remarks", "Survey"] as const;
}

export function getMasterSourceKeys() {
  return MASTER_SOURCE_KEYS;
}
