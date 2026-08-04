import { buildMasterOption, type MasterOption } from "@/lib/masterSourceRegistry";
import { getMasterConfig } from "@/lib/masterRegistry";
import type { OptionsSource } from "@/types/template";
import type { MasterRecord } from "@/types/master";

export type MasterRelationKey =
  | "products"
  | "companies"
  | "territories"
  | "specialities"
  | "degrees"
  | "hospitals"
  | "zones"
  | "regions"
  | "roles"
  | "employees"
  | "divisions"
  | "designations"
  | "doctors"
  | "retailers"
  | "beats"
  | "practice_locations";

export type MasterRelationConfig = {
  key: MasterRelationKey;
  endpoint: string;
  label: string;
  sourceKey: OptionsSource;
  emptyMessage: string;
  toOption: (record: MasterRecord) => MasterOption;
};

export const MASTER_RELATION_REGISTRY: Record<MasterRelationKey, MasterRelationConfig> = {
  products: {
    key: "products",
    endpoint: getMasterConfig("products").endpoint,
    label: "Product Master",
    sourceKey: "product_master",
    emptyMessage: "No active products found.",
    toOption: (record) => buildMasterOption("product_master", record),
  },
  companies: {
    key: "companies",
    endpoint: getMasterConfig("companies").endpoint,
    label: "Company Master",
    sourceKey: "company_master",
    emptyMessage: "No active companies found.",
    toOption: (record) => buildMasterOption("company_master", record),
  },
  territories: {
    key: "territories",
    endpoint: getMasterConfig("territories").endpoint,
    label: "Area / Territory Master",
    sourceKey: "territory_master",
    emptyMessage: "No active territories found. Create a Territory master first.",
    toOption: (record) => buildMasterOption("territory_master", record),
  },
  specialities: {
    key: "specialities",
    endpoint: getMasterConfig("specialities").endpoint,
    label: "Speciality Master",
    sourceKey: "speciality_master",
    emptyMessage: "No active specialities found.",
    toOption: (record) => buildMasterOption("speciality_master", record),
  },
  degrees: {
    key: "degrees",
    endpoint: getMasterConfig("degrees").endpoint,
    label: "Degree Master",
    sourceKey: "degree_master",
    emptyMessage: "No active degrees found.",
    toOption: (record) => buildMasterOption("degree_master", record),
  },
  hospitals: {
    key: "hospitals",
    endpoint: getMasterConfig("hospitals").endpoint,
    label: "Hospital / Clinic Master",
    sourceKey: "hospital_master",
    emptyMessage: "No active hospitals or clinics found.",
    toOption: (record) => buildMasterOption("hospital_master", record),
  },
  zones: {
    key: "zones",
    endpoint: getMasterConfig("zones").endpoint,
    label: "Zone Master",
    sourceKey: "zone_master",
    emptyMessage: "No active zones found.",
    toOption: (record) => buildMasterOption("zone_master", record),
  },
  regions: {
    key: "regions",
    endpoint: getMasterConfig("regions").endpoint,
    label: "Region Master",
    sourceKey: "region_master",
    emptyMessage: "No active regions found.",
    toOption: (record) => buildMasterOption("region_master", record),
  },
  roles: {
    key: "roles",
    endpoint: getMasterConfig("roles").endpoint,
    label: "Role Master",
    sourceKey: "role_master",
    emptyMessage: "No active roles found.",
    toOption: (record) => buildMasterOption("role_master", record),
  },
  employees: {
    key: "employees",
    endpoint: "/employees",
    label: "Employee Master",
    sourceKey: "employee_master",
    emptyMessage: "No active employees found.",
    toOption: (record) => buildMasterOption("employee_master", record),
  },
  divisions: {
    key: "divisions",
    endpoint: getMasterConfig("divisions").endpoint,
    label: "Division Master",
    sourceKey: "division_master",
    emptyMessage: "No active divisions found.",
    toOption: (record) => buildMasterOption("division_master", record),
  },
  designations: {
    key: "designations",
    endpoint: getMasterConfig("designations").endpoint,
    label: "Designation Master",
    sourceKey: "designation_master",
    emptyMessage: "No active designations found.",
    toOption: (record) => buildMasterOption("designation_master", record),
  },
  doctors: {
    key: "doctors",
    endpoint: getMasterConfig("doctors").endpoint,
    label: "Doctor Master",
    sourceKey: "doctor_master",
    emptyMessage: "No active doctors found. Create a Doctor master first.",
    toOption: (record) => buildMasterOption("doctor_master", record),
  },
  retailers: {
    key: "retailers",
    endpoint: getMasterConfig("retailers").endpoint,
    label: "Retailer Master",
    sourceKey: "retailer_master",
    emptyMessage: "No active retailers found. Create a Retailer master first.",
    toOption: (record) => buildMasterOption("retailer_master", record),
  },
  beats: {
    key: "beats",
    endpoint: getMasterConfig("beats").endpoint,
    label: "Beat Master",
    sourceKey: "beat_master",
    emptyMessage: "No active beats found. Create a Beat master first.",
    toOption: (record) => buildMasterOption("beat_master", record),
  },
  practice_locations: {
    key: "practice_locations",
    endpoint: getMasterConfig("practice_locations").endpoint,
    label: "Doctor Practice Location",
    sourceKey: "practice_location_master",
    emptyMessage: "No active practice locations found for the selected doctor.",
    toOption: (record) => buildMasterOption("practice_location_master", record),
  },
};

export function getMasterRelationConfig(key: MasterRelationKey) {
  return MASTER_RELATION_REGISTRY[key];
}