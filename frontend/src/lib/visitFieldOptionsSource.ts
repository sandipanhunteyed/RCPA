"use client";

import type { FieldOption } from "@/components/retailer-visits/ConfiguredField";
import {
  useBeats,
  useCompanies,
  useCompetitors,
  useDegrees,
  useDesignations,
  useDivisions,
  useDoctors,
  useEmployees,
  useHospitals,
  useProducts,
  useRegions,
  useRetailers,
  useSpecialities,
  useTerritories,
  useZones,
} from "@/lib/visitMasterOptions";
import type { VisitFieldType, VisitOptionsSource } from "@/types/visitTemplate";

/** Visit's own options-source registry, deliberately separate from Survey's
 * lib/masterSourceRegistry.ts (that one is keyed by Survey's 16-value OptionsSource enum and
 * carries Survey-only auto-master-mapping config -- the two enums don't overlap 1:1, and the
 * Survey module must not be touched). Kept minimal: just what a Visit field editor / live
 * preview needs to know about each source. */
export const VISIT_FIELD_TYPE_OPTIONS: Array<{ key: VisitFieldType; label: string }> = [
  { key: "text", label: "Text" },
  { key: "textarea", label: "Textarea" },
  { key: "number", label: "Number" },
  { key: "decimal", label: "Decimal" },
  { key: "currency", label: "Currency" },
  { key: "date", label: "Date" },
  { key: "time", label: "Time" },
  { key: "datetime", label: "Date & Time" },
  { key: "checkbox", label: "Checkbox" },
  { key: "radio", label: "Radio" },
  { key: "select", label: "Dropdown" },
  { key: "multiselect", label: "Multi-select" },
  { key: "gps", label: "GPS (captured, read-only)" },
  { key: "attachment", label: "Attachment (not available yet)" },
];

export const VISIT_OPTIONS_SOURCE_OPTIONS: Array<{ key: VisitOptionsSource; label: string }> = [
  { key: "static", label: "Static list (defined below)" },
  { key: "retailers", label: "Retailers" },
  { key: "doctors", label: "Doctors" },
  { key: "practice_locations", label: "Doctor Practice Locations (needs a doctor selected)" },
  { key: "products", label: "Products" },
  { key: "competitors", label: "Competitors" },
  { key: "hospitals", label: "Hospitals" },
  { key: "territories", label: "Territories" },
  { key: "beats", label: "Beats" },
  { key: "regions", label: "Regions" },
  { key: "zones", label: "Zones" },
  { key: "specialities", label: "Specialities" },
  { key: "degrees", label: "Degrees" },
  { key: "divisions", label: "Divisions" },
  { key: "designations", label: "Designations" },
  { key: "companies", label: "Companies" },
  { key: "employees", label: "Employees" },
];

const OPTIONS_ONLY_TYPES = new Set<VisitFieldType>(["select", "multiselect", "radio"]);

export function fieldTypeUsesOptions(fieldType: VisitFieldType): boolean {
  return OPTIONS_ONLY_TYPES.has(fieldType);
}

/** Resolves the live master list backing a given options_source. Practice locations depend on
 * a specific doctor (not available generically outside a real visit), so it always resolves to
 * an empty list here -- consistent with how the runtime workspace only loads it once a doctor
 * is chosen. */
export function useVisitMasterOptionsBySource(): Record<VisitOptionsSource, FieldOption[]> {
  const retailers = useRetailers();
  const doctors = useDoctors();
  const products = useProducts();
  const competitors = useCompetitors();
  const hospitals = useHospitals();
  const territories = useTerritories();
  const beats = useBeats();
  const regions = useRegions();
  const zones = useZones();
  const specialities = useSpecialities();
  const degrees = useDegrees();
  const divisions = useDivisions();
  const designations = useDesignations();
  const companies = useCompanies();
  const employees = useEmployees();

  const toOptions = (data: Array<{ id: string; name: string }> | undefined): FieldOption[] => (data ?? []).map((item) => ({ value: item.id, label: item.name }));

  return {
    static: [],
    retailers: toOptions(retailers.data),
    doctors: toOptions(doctors.data),
    practice_locations: [],
    products: toOptions(products.data),
    competitors: toOptions(competitors.data),
    hospitals: toOptions(hospitals.data),
    territories: toOptions(territories.data),
    beats: toOptions(beats.data),
    regions: toOptions(regions.data),
    zones: toOptions(zones.data),
    specialities: toOptions(specialities.data),
    degrees: toOptions(degrees.data),
    divisions: toOptions(divisions.data),
    designations: toOptions(designations.data),
    companies: toOptions(companies.data),
    employees: toOptions(employees.data),
  };
}
