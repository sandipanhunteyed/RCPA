export type MasterKey =
  | "products"
  | "retailers"
  | "competitors"
  | "doctors"
  | "hospitals"
  | "territories"
  | "beats"
  | "practice_locations"
  | "practice_schedules"
  | "specialities"
  | "degrees"
  | "companies"
  | "divisions"
  | "designations"
  | "zones"
  | "regions"
  | "roles"
  | "leave_types"
  | "holidays";

export type RelationSource =
  | "products"
  | "companies"
  | "territories"
  | "specialities"
  | "degrees"
  | "hospitals"
  | "zones"
  | "regions"
  | "doctors"
  | "retailers"
  | "beats"
  | "practice_locations";

export type MasterFormField = {
  name: string;
  label: string;
  section: string;
  type?: "text" | "email" | "number" | "date" | "time" | "select" | "select-static" | "textarea" | "readonly" | "boolean";
  required?: boolean;
  relationSource?: RelationSource;
  staticOptions?: { value: string; label: string }[];
  placeholder?: string;
  inputMode?: "text" | "numeric" | "decimal" | "email" | "tel";
  helperText?: string;
};

export type MasterRegistryItem = {
  key: MasterKey;
  label: string;
  singularLabel: string;
  endpoint: string;
  primaryField: string;
  codeField?: string;
  phoneFields?: string[];
  searchableFields?: string[];
  relationFields?: string[];
  duplicateIdentityRules?: string[];
  formFields: MasterFormField[];
};

function simpleMaster(label: string, singularLabel: string, endpoint: string, codeField = "code"): MasterRegistryItem {
  return {
    key: endpoint.slice(1) as MasterKey,
    label,
    singularLabel,
    endpoint,
    primaryField: "name",
    codeField,
    searchableFields: ["name", codeField, "description"],
    duplicateIdentityRules: ["Normalized name per company", "Code per company when provided"],
    formFields: [
      { name: "name", label: `${singularLabel} Name`, section: singularLabel, required: true },
      { name: codeField, label: `${singularLabel} Code`, section: singularLabel },
      { name: "description", label: "Description", section: "Summary", type: "textarea" },
    ],
  };
}

export const MASTER_REGISTRY: Record<MasterKey, MasterRegistryItem> = {
  products: {
    key: "products",
    label: "Products",
    singularLabel: "Product",
    endpoint: "/products",
    primaryField: "name",
    codeField: "sku",
    relationFields: ["manufacturer_id"],
    searchableFields: ["name", "sku", "brand", "category"],
    duplicateIdentityRules: ["Normalized product name per company", "SKU per company when provided"],
    formFields: [
      { name: "name", label: "Product Name", section: "Identity", required: true },
      { name: "sku", label: "Product Code / SKU", section: "Identity" },
      { name: "manufacturer_id", label: "Company", section: "Identity", type: "select", relationSource: "companies", helperText: "The manufacturer / brand owner, not your own tenant company." },
      { name: "brand", label: "Brand", section: "Identity" },
      { name: "product_group", label: "Product Group", section: "Identity" },
      { name: "category", label: "Category", section: "Identity" },
      { name: "composition", label: "Composition / Molecule", section: "Medical Details" },
      { name: "dosage_form", label: "Dosage Form", section: "Medical Details", placeholder: "Tablet, Syrup, Injection..." },
      { name: "pack", label: "Pack Size", section: "Packaging" },
      { name: "strength", label: "Strength", section: "Packaging" },
      { name: "unit_of_measure", label: "Unit of Measure", section: "Packaging", placeholder: "Strip of 10, Bottle of 100ml..." },
      { name: "hsn_code", label: "HSN Code", section: "Commercial" },
      { name: "opening_stock", label: "Opening Stock", section: "Inventory", type: "number", inputMode: "decimal" },
      { name: "current_stock", label: "Current Stock", section: "Inventory", type: "number", inputMode: "decimal" },
      { name: "reorder_level", label: "Reorder Level", section: "Inventory", type: "number", inputMode: "decimal" },
      { name: "launch_date", label: "Launch Date", section: "Commercial", type: "date" },
      { name: "marketing_status", label: "Marketing Status", section: "Commercial", placeholder: "active, discontinued, upcoming..." },
      { name: "image_url", label: "Product Image URL", section: "Additional" },
      { name: "description", label: "Description", section: "Additional", type: "textarea" },
    ],
  },
  retailers: {
    key: "retailers",
    label: "Retailers",
    singularLabel: "Retailer",
    endpoint: "/retailers",
    primaryField: "name",
    codeField: "retailer_code",
    phoneFields: ["phone"],
    relationFields: ["territory_id", "beat_id"],
    searchableFields: ["name", "retailer_code", "phone", "email"],
    duplicateIdentityRules: ["Normalized retailer name per company", "Retailer code per company when provided", "Name plus phone/territory during import preview"],
    formFields: [
      { name: "name", label: "Retailer Name", section: "Identity", required: true },
      { name: "retailer_code", label: "Retailer Code", section: "Identity" },
      { name: "retailer_type", label: "Party Type (Chemist / Stockist)", section: "Identity", placeholder: "Chemist, Stockist, Hospital Pharmacy, Distributor..." },
      { name: "contact_person", label: "Contact Person", section: "Contact" },
      { name: "phone", label: "Phone", section: "Contact", inputMode: "tel" },
      { name: "email", label: "Email", section: "Contact", type: "email", inputMode: "email" },
      { name: "territory_id", label: "Territory", section: "Location", type: "select", relationSource: "territories" },
      { name: "beat_id", label: "Beat", section: "Location", type: "select", relationSource: "beats" },
      { name: "pincode", label: "Pincode", section: "Location", type: "readonly" },
      { name: "area", label: "Area", section: "Location", type: "readonly" },
      { name: "city", label: "City", section: "Location", type: "readonly" },
      { name: "district", label: "District", section: "Location", type: "readonly" },
      { name: "state", label: "State", section: "Location", type: "readonly" },
      { name: "zone_name", label: "Zone", section: "Location", type: "readonly" },
      { name: "region_name", label: "Region", section: "Location", type: "readonly" },
      { name: "address", label: "Address Line", section: "Location", type: "textarea" },
      { name: "gst", label: "GST", section: "Compliance" },
      { name: "drug_license", label: "Drug License", section: "Compliance" },
      { name: "latitude", label: "Latitude", section: "GPS & Geofence", type: "readonly", helperText: "Verified master location -- changed only via the Retailer Location Update request/approval workflow, not this form." },
      { name: "longitude", label: "Longitude", section: "GPS & Geofence", type: "readonly" },
      { name: "location_verification_status", label: "Verification Status", section: "GPS & Geofence", type: "readonly" },
      { name: "geofence_radius_meters", label: "Geofence Radius (meters)", section: "GPS & Geofence", type: "number", inputMode: "decimal", helperText: "Leave blank to use the company default arrival radius." },
    ],
  },
  competitors: {
    key: "competitors",
    label: "Competitors",
    singularLabel: "Competitor",
    endpoint: "/competitors",
    primaryField: "name",
    codeField: "competitor_code",
    relationFields: ["company_master_id", "product_id"],
    searchableFields: ["name", "competitor_code", "brand", "category"],
    duplicateIdentityRules: ["Normalized competitor name per company", "Competitor code per company when provided", "Competitor name + linked company/product in import preview"],
    formFields: [
      { name: "name", label: "Competitor Name", section: "Identity", required: true },
      { name: "competitor_code", label: "Competitor Code", section: "Identity" },
      { name: "company_master_id", label: "Company", section: "Identity", type: "select", relationSource: "companies" },
      { name: "brand", label: "Brand", section: "Identity" },
      { name: "product_id", label: "Product", section: "Identity", type: "select", relationSource: "products" },
      { name: "pack", label: "Pack", section: "Product Detail" },
      { name: "strength", label: "Strength", section: "Product Detail" },
      { name: "category", label: "Category", section: "Product Detail" },
      { name: "mrp", label: "MRP", section: "Pricing", type: "number", inputMode: "decimal" },
      { name: "ptr", label: "PTR", section: "Pricing", type: "number", inputMode: "decimal" },
      { name: "pts", label: "PTS", section: "Pricing", type: "number", inputMode: "decimal" },
    ],
  },
  doctors: {
    key: "doctors",
    label: "Doctors",
    singularLabel: "Doctor",
    endpoint: "/doctors",
    primaryField: "name",
    codeField: "doctor_code",
    phoneFields: ["phone", "alternate_phone"],
    relationFields: ["speciality_id", "degree_id", "hospital_id", "territory_id"],
    searchableFields: ["name", "doctor_code", "phone", "email"],
    duplicateIdentityRules: ["Doctor code per company", "Normalized doctor name plus registration or phone during import preview"],
    formFields: [
      { name: "name", label: "Doctor Name", section: "Identity", required: true },
      { name: "doctor_code", label: "Doctor Code", section: "Identity" },
      { name: "registration_number", label: "Registration Number", section: "Identity" },
      { name: "speciality_id", label: "Speciality", section: "Clinical", type: "select", relationSource: "specialities" },
      { name: "degree_id", label: "Degree", section: "Clinical", type: "select", relationSource: "degrees" },
      { name: "hospital_id", label: "Hospital / Clinic", section: "Clinical", type: "select", relationSource: "hospitals" },
      { name: "clinic", label: "Clinic", section: "Clinical" },
      { name: "territory_id", label: "Territory", section: "Location", type: "select", relationSource: "territories" },
      { name: "pincode", label: "Pincode", section: "Location", type: "readonly" },
      { name: "area", label: "Area", section: "Location", type: "readonly" },
      { name: "city", label: "City", section: "Location", type: "readonly" },
      { name: "district", label: "District", section: "Location", type: "readonly" },
      { name: "state", label: "State", section: "Location", type: "readonly" },
      { name: "zone_name", label: "Zone", section: "Location", type: "readonly" },
      { name: "region_name", label: "Region", section: "Location", type: "readonly" },
      { name: "address", label: "Address Line", section: "Location", type: "textarea" },
      { name: "phone", label: "Phone", section: "Contact", inputMode: "tel" },
      { name: "alternate_phone", label: "Alternate Phone", section: "Contact", inputMode: "tel" },
      { name: "email", label: "Email", section: "Contact", type: "email", inputMode: "email" },
    ],
  },
  hospitals: {
    key: "hospitals",
    label: "Hospitals / Clinics",
    singularLabel: "Hospital / Clinic",
    endpoint: "/hospitals",
    primaryField: "name",
    codeField: "hospital_code",
    phoneFields: ["phone", "alternate_phone"],
    relationFields: ["territory_id", "beat_id"],
    searchableFields: ["name", "hospital_code", "phone", "email", "departments"],
    duplicateIdentityRules: ["Normalized hospital name per company", "Hospital code per company when provided", "Name plus territory during import preview"],
    formFields: [
      { name: "name", label: "Hospital / Clinic Name", section: "Identity", required: true },
      { name: "hospital_code", label: "Hospital Code", section: "Identity" },
      { name: "hospital_type", label: "Hospital Type", section: "Identity" },
      { name: "ownership", label: "Ownership", section: "Identity" },
      { name: "territory_id", label: "Territory", section: "Location", type: "select", relationSource: "territories" },
      { name: "beat_id", label: "Beat", section: "Location", type: "select", relationSource: "beats" },
      { name: "pincode", label: "Pincode", section: "Location", type: "readonly" },
      { name: "area", label: "Area", section: "Location", type: "readonly" },
      { name: "city", label: "City", section: "Location", type: "readonly" },
      { name: "district", label: "District", section: "Location", type: "readonly" },
      { name: "state", label: "State", section: "Location", type: "readonly" },
      { name: "zone_name", label: "Zone", section: "Location", type: "readonly" },
      { name: "region_name", label: "Region", section: "Location", type: "readonly" },
      { name: "address", label: "Address Line", section: "Location", type: "textarea" },
      { name: "phone", label: "Phone", section: "Contact", inputMode: "tel" },
      { name: "alternate_phone", label: "Alternate Phone", section: "Contact", inputMode: "tel" },
      { name: "email", label: "Email", section: "Contact", type: "email", inputMode: "email" },
      { name: "departments", label: "Departments", section: "Clinical", type: "textarea" },
    ],
  },
  territories: {
    key: "territories",
    label: "Territories",
    singularLabel: "Territory",
    endpoint: "/territories",
    primaryField: "name",
    searchableFields: ["name", "area", "city", "pincode", "beat"],
    relationFields: ["zone_id", "region_id"],
    duplicateIdentityRules: ["Normalized territory name + area + pincode per company"],
    formFields: [
      { name: "pincode", label: "Pincode", section: "Location", inputMode: "numeric" },
      { name: "name", label: "Territory Name", section: "Location", required: true },
      { name: "area", label: "Area", section: "Location" },
      { name: "beat", label: "Beat (Legacy Text)", section: "Location", helperText: "Free-text legacy field kept for backward compatibility. Manage real Beats from the Beats master." },
      { name: "city", label: "City", section: "Location" },
      { name: "district", label: "District", section: "Location" },
      { name: "state", label: "State", section: "Location" },
      { name: "zone_id", label: "Zone", section: "Location", type: "select", relationSource: "zones" },
      { name: "region_id", label: "Region", section: "Location", type: "select", relationSource: "regions" },
    ],
  },
  beats: {
    key: "beats",
    label: "Beats",
    singularLabel: "Beat",
    endpoint: "/beats",
    primaryField: "name",
    codeField: "code",
    relationFields: ["territory_id"],
    searchableFields: ["name", "code", "description"],
    duplicateIdentityRules: ["Normalized beat name per territory per company"],
    formFields: [
      { name: "name", label: "Beat Name", section: "Identity", required: true },
      { name: "code", label: "Beat Code", section: "Identity" },
      { name: "territory_id", label: "Territory", section: "Location", type: "select", relationSource: "territories", required: true },
      { name: "description", label: "Description", section: "Summary", type: "textarea" },
    ],
  },
  practice_locations: {
    key: "practice_locations",
    label: "Practice Locations",
    singularLabel: "Practice Location",
    endpoint: "/doctor-practice-locations",
    primaryField: "clinic_name",
    relationFields: ["doctor_id", "hospital_id", "retailer_id", "territory_id"],
    searchableFields: ["clinic_name", "address", "city", "pincode"],
    duplicateIdentityRules: ["Doctor plus clinic name per company"],
    formFields: [
      { name: "doctor_id", label: "Doctor", section: "Identity", type: "select", relationSource: "doctors", required: true },
      { name: "clinic_name", label: "Clinic / Location Name", section: "Identity" },
      {
        name: "location_type", label: "Location Type", section: "Identity", type: "select-static", helperText: "Defaults to Clinic when left blank.",
        staticOptions: [
          { value: "clinic", label: "Clinic" }, { value: "hospital", label: "Hospital" }, { value: "nursing_home", label: "Nursing Home" },
          { value: "diagnostic_centre", label: "Diagnostic Centre" }, { value: "personal_chamber", label: "Personal Chamber" },
          { value: "retailer_chamber", label: "Retailer Chamber" }, { value: "other", label: "Other" },
        ],
      },
      { name: "hospital_id", label: "Hospital (when Location Type is hospital)", section: "Identity", type: "select", relationSource: "hospitals" },
      { name: "retailer_id", label: "Retailer (when Location Type is retailer_chamber)", section: "Identity", type: "select", relationSource: "retailers" },
      { name: "territory_id", label: "Territory", section: "Location", type: "select", relationSource: "territories" },
      { name: "address", label: "Address", section: "Location", type: "textarea" },
      { name: "city", label: "City", section: "Location" },
      { name: "district", label: "District", section: "Location" },
      { name: "state", label: "State", section: "Location" },
      { name: "pincode", label: "Pincode", section: "Location", inputMode: "numeric" },
      { name: "contact_number", label: "Contact Number", section: "Contact", inputMode: "tel" },
      { name: "latitude", label: "Latitude", section: "GPS & Geofence", type: "number", inputMode: "decimal", helperText: "Use Capture Current Location below, or paste from a maps app." },
      { name: "longitude", label: "Longitude", section: "GPS & Geofence", type: "number", inputMode: "decimal" },
      { name: "location_accuracy_meters", label: "Accuracy (meters)", section: "GPS & Geofence", type: "number", inputMode: "decimal" },
      {
        name: "location_source", label: "Location Source", section: "GPS & Geofence", type: "select-static",
        staticOptions: [
          { value: "gps", label: "GPS" }, { value: "network", label: "Network" }, { value: "manual", label: "Manual" },
          { value: "imported", label: "Imported" }, { value: "admin_corrected", label: "Admin Corrected" },
        ],
      },
      {
        name: "location_verification_status", label: "Verification Status", section: "GPS & Geofence", type: "select-static",
        helperText: "Set to Manually Verified once you've confirmed this location in person or against a trusted source.",
        staticOptions: [
          { value: "unverified", label: "Unverified" }, { value: "gps_verified", label: "GPS Verified" },
          { value: "manually_verified", label: "Manually Verified" }, { value: "disputed", label: "Disputed" },
        ],
      },
      { name: "geofence_radius_meters", label: "Geofence Radius (meters)", section: "GPS & Geofence", type: "number", inputMode: "decimal", helperText: "Leave blank to use the company default arrival radius." },
      { name: "location_captured_at", label: "Last Captured At", section: "GPS & Geofence", type: "readonly" },
      { name: "location_captured_by", label: "Captured By (user id)", section: "GPS & Geofence", type: "readonly" },
    ],
  },
  specialities: simpleMaster("Specialities", "Speciality", "/specialities"),
  degrees: {
    key: "degrees",
    label: "Degrees",
    singularLabel: "Degree",
    endpoint: "/degrees",
    primaryField: "name",
    codeField: "code",
    searchableFields: ["name", "code", "short_name", "description"],
    duplicateIdentityRules: ["Normalized name per company", "Code per company when provided"],
    formFields: [
      { name: "name", label: "Degree Name", section: "Degree", required: true },
      { name: "code", label: "Degree Code", section: "Degree" },
      { name: "short_name", label: "Short Name", section: "Degree" },
      { name: "description", label: "Description", section: "Summary", type: "textarea" },
    ],
  },
  companies: {
    key: "companies",
    label: "Companies",
    singularLabel: "Company",
    endpoint: "/companies",
    primaryField: "name",
    codeField: "code",
    phoneFields: ["phone"],
    searchableFields: ["name", "code", "phone", "email"],
    duplicateIdentityRules: ["Normalized company name per company", "Company code when provided"],
    formFields: [
      { name: "name", label: "Company Name", section: "Identity", required: true },
      { name: "code", label: "Company Code", section: "Identity" },
      { name: "phone", label: "Phone", section: "Contact", inputMode: "tel" },
      { name: "email", label: "Email", section: "Contact", type: "email", inputMode: "email" },
      { name: "address", label: "Address", section: "Contact", type: "textarea" },
      { name: "gst", label: "GST", section: "Compliance" },
      { name: "pan", label: "PAN", section: "Compliance" },
      { name: "website", label: "Website", section: "Compliance" },
    ],
  },
  divisions: simpleMaster("Divisions", "Division", "/divisions"),
  designations: simpleMaster("Designations", "Designation", "/designations"),
  zones: simpleMaster("Zones", "Zone", "/zones"),
  regions: {
    key: "regions",
    label: "Regions",
    singularLabel: "Region",
    endpoint: "/regions",
    primaryField: "name",
    codeField: "code",
    relationFields: ["zone_id"],
    searchableFields: ["name", "code", "description"],
    duplicateIdentityRules: ["Normalized name per company", "Code per company when provided"],
    formFields: [
      { name: "name", label: "Region Name", section: "Region", required: true },
      { name: "code", label: "Region Code", section: "Region" },
      { name: "zone_id", label: "Zone", section: "Region", type: "select", relationSource: "zones" },
      { name: "description", label: "Description", section: "Summary", type: "textarea" },
    ],
  },
  roles: simpleMaster("Roles", "Role", "/roles"),
  leave_types: {
    key: "leave_types",
    label: "Leave Types",
    singularLabel: "Leave Type",
    endpoint: "/leave-types",
    primaryField: "name",
    codeField: "code",
    searchableFields: ["name", "code"],
    duplicateIdentityRules: ["Normalized name per company"],
    formFields: [
      { name: "name", label: "Leave Type Name", section: "Leave Type", required: true, placeholder: "e.g. Casual Leave" },
      { name: "code", label: "Code", section: "Leave Type", placeholder: "e.g. CL" },
      { name: "annual_quota_days", label: "Annual Quota (days)", section: "Leave Type", type: "number", inputMode: "numeric" },
      { name: "is_paid", label: "Paid Leave", section: "Leave Type", type: "boolean" },
    ],
  },
  holidays: {
    key: "holidays",
    label: "Holidays",
    singularLabel: "Holiday",
    endpoint: "/holidays",
    primaryField: "name",
    relationFields: ["territory_id"],
    searchableFields: ["name"],
    duplicateIdentityRules: ["Name plus date per company"],
    formFields: [
      { name: "name", label: "Holiday Name", section: "Holiday", required: true, placeholder: "e.g. Independence Day" },
      { name: "holiday_date", label: "Date", section: "Holiday", type: "date", required: true, placeholder: "YYYY-MM-DD" },
      { name: "is_optional", label: "Restricted Holiday (Optional)", section: "Holiday", type: "boolean", helperText: "Unchecked = Mandatory Holiday." },
      { name: "territory_id", label: "Applicable Territory", section: "Holiday", type: "select", relationSource: "territories", helperText: "Leave blank for a company-wide holiday." },
    ],
  },
  practice_schedules: {
    key: "practice_schedules",
    label: "Practice Schedules",
    singularLabel: "Practice Schedule",
    endpoint: "/doctor-practice-schedules",
    primaryField: "practice_location_id",
    relationFields: ["practice_location_id"],
    searchableFields: [],
    duplicateIdentityRules: ["Practice Location plus day and time per company"],
    formFields: [
      { name: "practice_location_id", label: "Practice Location", section: "Schedule", type: "select", relationSource: "practice_locations", required: true },
      {
        name: "day_of_week", label: "Day", section: "Schedule", type: "select-static", required: true,
        staticOptions: [
          { value: "0", label: "Monday" }, { value: "1", label: "Tuesday" }, { value: "2", label: "Wednesday" },
          { value: "3", label: "Thursday" }, { value: "4", label: "Friday" }, { value: "5", label: "Saturday" },
          { value: "6", label: "Sunday" },
        ],
      },
      { name: "start_time", label: "Start Time", section: "Schedule", type: "time", required: true },
      { name: "end_time", label: "End Time", section: "Schedule", type: "time", required: true },
      {
        name: "frequency", label: "Frequency", section: "Schedule", type: "select-static",
        staticOptions: [
          { value: "weekly", label: "Weekly" }, { value: "biweekly", label: "Biweekly" },
          { value: "monthly", label: "Monthly" }, { value: "by_appointment", label: "By Appointment" },
        ],
      },
      { name: "valid_from", label: "Valid From", section: "Validity", type: "date" },
      { name: "valid_to", label: "Valid To", section: "Validity", type: "date" },
      { name: "appointment_notes", label: "Appointment Notes", section: "Additional", type: "textarea" },
    ],
  },
};

export const MASTER_KEYS = Object.keys(MASTER_REGISTRY) as MasterKey[];

export function getMasterConfig(key: MasterKey) {
  return MASTER_REGISTRY[key];
}
