import { formatPracticeTimings } from "@/components/retailer-visits/PracticeLocationPicker";
import { MASTER_REGISTRY, type MasterKey } from "@/lib/masterRegistry";
import type { MasterRecord } from "@/types/master";

export type MasterColumn = {
  key: string;
  heading: string;
  type: "identity" | "text" | "phone" | "status" | "updated";
  required?: boolean;
  defaultVisible?: boolean;
  getValue: (row: MasterRecord, lookups?: LookupMaps) => string;
  getSecondary?: (row: MasterRecord, lookups?: LookupMaps) => string;
};

export type LookupMaps = Partial<Record<MasterKey, Record<string, MasterRecord>>>;

function text(value: unknown, fallback = "-") {
  const cleaned = String(value ?? "").trim();
  return cleaned || fallback;
}

function shortId(row: MasterRecord) {
  return `ID ${row.id.slice(0, 8)}`;
}

const DAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function currency(value: unknown) {
  if (value === null || value === undefined || value === "") return "Not priced";
  const numeric = Number(value);
  if (Number.isNaN(numeric)) return "Not priced";
  return `₹${numeric.toFixed(2)}`;
}

function lookupName(lookups: LookupMaps | undefined, key: MasterKey, id: unknown, fallback?: unknown) {
  const found = id ? lookups?.[key]?.[String(id)] : undefined;
  return text(found?.name ?? fallback);
}

function territoryLabel(row: MasterRecord, lookups?: LookupMaps) {
  const territory = row.territory_id ? lookups?.territories?.[String(row.territory_id)] : undefined;
  return text(territory?.name ?? row.territory_name ?? row.territory, "Not assigned");
}

function territoryArea(row: MasterRecord, lookups?: LookupMaps) {
  const territory = row.territory_id ? lookups?.territories?.[String(row.territory_id)] : undefined;
  return text(territory?.area ?? row.area);
}

function territoryZone(row: MasterRecord, lookups?: LookupMaps) {
  const territory = row.territory_id ? lookups?.territories?.[String(row.territory_id)] : undefined;
  return text(territory?.zone_name ?? territory?.zone ?? row.zone_name ?? row.zone);
}

function territoryRegion(row: MasterRecord, lookups?: LookupMaps) {
  const territory = row.territory_id ? lookups?.territories?.[String(row.territory_id)] : undefined;
  return text(territory?.region_name ?? territory?.region ?? row.region_name ?? row.region);
}

export { MasterKey };

export const MASTER_TABLE_REGISTRY: Record<MasterKey, MasterColumn[]> = {
  products: [
    { key: "product", heading: "Product", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.sku || row.code, shortId(row)) },
    { key: "product_code", heading: "Product Code", type: "text", getValue: (row) => text(row.sku || row.code) },
    { key: "company", heading: "Company", type: "text", getValue: (row) => text(row.manufacturer_name, "Not assigned") },
    { key: "brand", heading: "Brand", type: "text", getValue: (row) => text(row.brand) },
    { key: "composition", heading: "Composition", type: "text", getValue: (row) => text(row.composition), defaultVisible: false },
    { key: "strength_pack", heading: "Strength / Pack", type: "text", getValue: (row) => text([row.strength, row.pack].filter(Boolean).join(" / ")) },
    { key: "current_mrp", heading: "Current MRP", type: "text", getValue: (row) => currency(row.current_mrp) },
    { key: "current_ptr", heading: "Current PTR", type: "text", getValue: (row) => currency(row.current_ptr) },
    { key: "current_pts", heading: "Current PTS", type: "text", getValue: (row) => currency(row.current_pts), defaultVisible: false },
    { key: "price_effective_from", heading: "Price Effective From", type: "text", getValue: (row) => text(row.current_price_effective_from), defaultVisible: false },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  retailers: [
    { key: "retailer", heading: "Retailer", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.retailer_code || row.code, shortId(row)) },
    { key: "retailer_type", heading: "Retailer Type", type: "text", getValue: (row) => text(row.retailer_type), defaultVisible: false },
    { key: "phone", heading: "Contact Number", type: "phone", getValue: (row) => text(row.phone) },
    { key: "territory", heading: "Territory / Area", type: "text", getValue: (row, lookups) => territoryLabel(row, lookups), getSecondary: (row, lookups) => territoryArea(row, lookups) },
    { key: "beat", heading: "Beat", type: "text", getValue: (row, lookups) => lookupName(lookups, "beats", row.beat_id, "Not assigned") },
    { key: "address", heading: "Address", type: "text", getValue: (row) => text(row.address), getSecondary: (row) => text(row.city) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  competitors: [
    { key: "competitor", heading: "Competitor", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.competitor_code, shortId(row)) },
    { key: "company", heading: "Company", type: "text", getValue: (row, lookups) => lookupName(lookups, "companies", row.company_master_id, row.company) },
    { key: "brand", heading: "Brand", type: "text", getValue: (row) => text(row.brand) },
    { key: "product", heading: "Product", type: "text", getValue: (row, lookups) => lookupName(lookups, "products", row.product_id, row.product || row.product_name) },
    { key: "pack_strength", heading: "Pack / Strength", type: "text", getValue: (row) => text([row.pack, row.strength].filter(Boolean).join(" / ")) },
    { key: "category", heading: "Category", type: "text", getValue: (row) => text(row.category) },
    { key: "mrp", heading: "MRP", type: "text", getValue: (row) => currency(row.mrp) },
    { key: "ptr", heading: "PTR", type: "text", getValue: (row) => currency(row.ptr) },
    { key: "pts", heading: "PTS", type: "text", getValue: (row) => currency(row.pts), defaultVisible: false },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  doctors: [
    { key: "doctor", heading: "Doctor", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.doctor_code, shortId(row)) },
    { key: "doctor_code", heading: "Doctor Code", type: "text", getValue: (row) => text(row.doctor_code) },
    { key: "phone", heading: "Phone", type: "phone", getValue: (row) => text(row.phone), getSecondary: (row) => text(row.alternate_phone, "") },
    { key: "speciality", heading: "Speciality", type: "text", getValue: (row, lookups) => lookupName(lookups, "specialities", row.speciality_id, row.speciality_name) },
    { key: "degree", heading: "Degree", type: "text", getValue: (row, lookups) => lookupName(lookups, "degrees", row.degree_id, row.degree_name) },
    { key: "hospital", heading: "Hospital / Clinic", type: "text", getValue: (row, lookups) => lookupName(lookups, "hospitals", row.hospital_id, row.hospital_name || row.clinic) },
    { key: "territory", heading: "Territory", type: "text", getValue: (row, lookups) => territoryLabel(row, lookups), getSecondary: (row, lookups) => territoryArea(row, lookups) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  hospitals: [
    { key: "hospital", heading: "Hospital / Clinic", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.hospital_code, shortId(row)) },
    { key: "type", heading: "Type", type: "text", getValue: (row) => text(row.hospital_type) },
    { key: "ownership", heading: "Ownership", type: "text", getValue: (row) => text(row.ownership), defaultVisible: false },
    { key: "territory", heading: "Territory", type: "text", getValue: (row, lookups) => territoryLabel(row, lookups), getSecondary: (row, lookups) => territoryArea(row, lookups) },
    { key: "beat", heading: "Beat", type: "text", getValue: (row, lookups) => lookupName(lookups, "beats", row.beat_id, "Not assigned"), defaultVisible: false },
    { key: "city", heading: "City", type: "text", getValue: (row) => text(row.city) },
    { key: "phone", heading: "Phone", type: "phone", getValue: (row) => text(row.phone), getSecondary: (row) => text(row.email, "") },
    { key: "departments", heading: "Departments", type: "text", getValue: (row) => text(row.departments) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  territories: [
    { key: "territory", heading: "Territory", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.area, shortId(row)) },
    { key: "pincode", heading: "Pincode", type: "text", getValue: (row) => text(row.pincode) },
    { key: "beat", heading: "Beat (Legacy)", type: "text", getValue: (row) => text(row.beat), defaultVisible: false },
    { key: "city", heading: "City", type: "text", getValue: (row) => text(row.city) },
    { key: "district", heading: "District", type: "text", getValue: (row) => text(row.district) },
    { key: "state", heading: "State", type: "text", getValue: (row) => text(row.state) },
    { key: "zone", heading: "Zone", type: "text", getValue: (row, lookups) => lookupName(lookups, "zones", row.zone_id, row.zone_name || row.zone) },
    { key: "region", heading: "Region", type: "text", getValue: (row, lookups) => lookupName(lookups, "regions", row.region_id, row.region_name || row.region) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  beats: [
    { key: "beat", heading: "Beat", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.code, shortId(row)) },
    { key: "territory", heading: "Territory", type: "text", getValue: (row, lookups) => territoryLabel(row, lookups) },
    { key: "description", heading: "Description", type: "text", getValue: (row) => text(row.description) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  practice_locations: [
    { key: "location", heading: "Practice Location", type: "identity", required: true, getValue: (row) => text(row.clinic_name, "Practice location"), getSecondary: (row) => text(row.location_type, shortId(row)) },
    { key: "doctor", heading: "Doctor", type: "text", getValue: (row, lookups) => lookupName(lookups, "doctors", row.doctor_id) },
    { key: "timings", heading: "Clinic Timings", type: "text", getValue: (row) => formatPracticeTimings(row.schedules) || "-" },
    { key: "territory", heading: "Territory", type: "text", getValue: (row, lookups) => territoryLabel(row, lookups) },
    { key: "city", heading: "City", type: "text", getValue: (row) => text(row.city) },
    { key: "contact", heading: "Contact", type: "phone", getValue: (row) => text(row.contact_number) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  specialities: [
    { key: "speciality", heading: "Speciality", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.code, shortId(row)) },
    { key: "code", heading: "Code", type: "text", getValue: (row) => text(row.code) },
    { key: "description", heading: "Description", type: "text", getValue: (row) => text(row.description) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  degrees: [
    { key: "degree", heading: "Degree", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.code, shortId(row)) },
    { key: "code", heading: "Code", type: "text", getValue: (row) => text(row.code) },
    { key: "description", heading: "Description", type: "text", getValue: (row) => text(row.short_name || row.description) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  companies: [
    { key: "company", heading: "Company", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.code, shortId(row)) },
    { key: "code", heading: "Code", type: "text", getValue: (row) => text(row.code) },
    { key: "contact", heading: "Contact", type: "phone", getValue: (row) => text(row.phone), getSecondary: (row) => text(row.email, "") },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  divisions: [
    { key: "division", heading: "Division", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.code, shortId(row)) },
    { key: "code", heading: "Code", type: "text", getValue: (row) => text(row.code) },
    { key: "description", heading: "Description", type: "text", getValue: (row) => text(row.description) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  designations: [
    { key: "designation", heading: "Designation", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.code, shortId(row)) },
    { key: "code", heading: "Code", type: "text", getValue: (row) => text(row.code) },
    { key: "description", heading: "Description", type: "text", getValue: (row) => text(row.description) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  zones: [
    { key: "zone", heading: "Zone", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.code, shortId(row)) },
    { key: "code", heading: "Code", type: "text", getValue: (row) => text(row.code) },
    { key: "description", heading: "Description", type: "text", getValue: (row) => text(row.description) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  regions: [
    { key: "region", heading: "Region", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.code, shortId(row)) },
    { key: "code", heading: "Code", type: "text", getValue: (row) => text(row.code) },
    { key: "zone", heading: "Zone", type: "text", getValue: (row, lookups) => lookupName(lookups, "zones", row.zone_id, row.zone_name || row.zone) },
    { key: "description", heading: "Description", type: "text", getValue: (row) => text(row.description) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  roles: [
    { key: "role", heading: "Role", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.code, shortId(row)) },
    { key: "code", heading: "Code", type: "text", getValue: (row) => text(row.code) },
    { key: "description", heading: "Description", type: "text", getValue: (row) => text(row.description) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  leave_types: [
    { key: "leave_type", heading: "Leave Type", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.code, shortId(row)) },
    { key: "quota", heading: "Annual Quota (days)", type: "text", getValue: (row) => text(row.annual_quota_days) },
    { key: "paid", heading: "Paid", type: "text", getValue: (row) => (row.is_paid ? "Paid" : "Unpaid") },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  holidays: [
    { key: "holiday", heading: "Holiday", type: "identity", required: true, getValue: (row) => text(row.name), getSecondary: (row) => text(row.holiday_date, shortId(row)) },
    { key: "date", heading: "Date", type: "text", getValue: (row) => text(row.holiday_date) },
    { key: "optional", heading: "Type", type: "text", getValue: (row) => (row.is_optional ? "Restricted" : "Mandatory") },
    { key: "territory", heading: "Applicable Territory", type: "text", getValue: (row, lookups) => (row.territory_id ? territoryLabel(row, lookups) : text(null, "Company-wide")) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
  practice_schedules: [
    {
      key: "location", heading: "Practice Location", type: "identity", required: true,
      getValue: (row, lookups) => text(lookups?.practice_locations?.[String(row.practice_location_id)]?.clinic_name, "Practice Schedule"),
      getSecondary: shortId,
    },
    { key: "day", heading: "Day", type: "text", getValue: (row) => text(DAY_LABELS[Number(row.day_of_week)]) },
    { key: "time", heading: "Time", type: "text", getValue: (row) => `${text(row.start_time)} - ${text(row.end_time)}` },
    { key: "frequency", heading: "Frequency", type: "text", getValue: (row) => text(row.frequency) },
    { key: "status", heading: "Status", type: "status", required: true, getValue: (row) => (row.is_active ? "Active" : "Inactive") },
    { key: "updated", heading: "Updated", type: "updated", required: true, getValue: (row) => text(row.updated_at) },
  ],
};

export const MASTER_COLUMN_STORAGE_KEYS = Object.fromEntries(
  (Object.keys(MASTER_REGISTRY) as MasterKey[]).map((key) => [key, `master-table-columns:${key}`])
) as Record<MasterKey, string>;
