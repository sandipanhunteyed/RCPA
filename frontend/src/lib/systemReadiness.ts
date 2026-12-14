"use client";

import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { api, pageUrl } from "@/lib/api";
import { fetchLocationIntelligenceSettings } from "@/lib/nearbyApi";
import { fetchDefaultVisitTemplate } from "@/lib/visitTemplateApi";
import type { Page } from "@/types/master";

const VERIFIED_STATUSES = new Set(["gps_verified", "manually_verified"]);

export type ReadinessStatus = "ready" | "warning" | "missing" | "not_configured";

export type ReadinessItem = {
  key: string;
  label: string;
  status: ReadinessStatus;
  detail: string;
  configureHref: string;
  configureLabel: string;
  /** Whether this specific item, if not ready, should block Retailer Visit creation entirely. */
  blocksVisitCreation: boolean;
};

const STATUS_ICON: Record<ReadinessStatus, string> = {
  ready: "✔",
  warning: "⚠",
  missing: "❌",
  not_configured: "❌",
};

export function readinessIcon(status: ReadinessStatus) {
  return STATUS_ICON[status];
}

async function countOf(endpoint: string): Promise<number> {
  const response = await api<Page<{ id: string }>>(pageUrl(endpoint, { size: 1 }));
  return response.total ?? 0;
}

async function listOf<T>(endpoint: string): Promise<T[]> {
  const response = await api<Page<T>>(pageUrl(endpoint, { size: 200 }));
  return response.items;
}

type RoleRecord = { id: string; name: string };
type PermissionRecord = { id: string; code: string };
type ProductRecord = { id: string; current_mrp: string | number | null; current_ptr: string | number | null; current_pts: string | number | null };
type RetailerRecord = { id: string; territory_id: string | null; beat_id: string | null; location_verification_status: string | null; latitude: number | string | null; longitude: number | string | null; location_accuracy_meters: number | string | null };
type DoctorRecord = { id: string };
type PracticeLocationRecord = { id: string; doctor_id: string; latitude: number | string | null; longitude: number | string | null; location_verification_status: string | null; schedules: unknown[] };
type EmployeeRecord = { id: string; manager_id: string | null; territory_id: string | null };

/** Aggregates readiness signal from existing, unmodified read endpoints -- no new backend
 * endpoint was added for this. Each count query uses size=1 purely to read `.total` cheaply. */
export function useSystemReadiness() {
  const template = useQuery({ queryKey: ["default-visit-template"], queryFn: fetchDefaultVisitTemplate });

  const countQueries = useQueries({
    queries: [
      { queryKey: ["readiness-count", "territories"], queryFn: () => countOf("/territories") },
      { queryKey: ["readiness-count", "beats"], queryFn: () => countOf("/beats") },
      { queryKey: ["readiness-count", "retailers"], queryFn: () => countOf("/retailers") },
      { queryKey: ["readiness-count", "doctors"], queryFn: () => countOf("/doctors") },
      { queryKey: ["readiness-count", "competitors"], queryFn: () => countOf("/competitors") },
      { queryKey: ["readiness-count", "hospitals"], queryFn: () => countOf("/hospitals") },
      { queryKey: ["readiness-count", "users"], queryFn: () => countOf("/users") },
      { queryKey: ["readiness-count", "products"], queryFn: () => countOf("/products") },
    ],
  });
  const [territories, beats, retailers, doctors, competitors, hospitals, users, products] = countQueries;

  const roles = useQuery({
    queryKey: ["readiness-roles"],
    queryFn: () => api<Page<RoleRecord>>(pageUrl("/roles", { size: 50 })),
  });
  const firstRoleId = roles.data?.items[0]?.id;
  const firstRolePermissions = useQuery({
    queryKey: ["readiness-role-permissions", firstRoleId],
    queryFn: () => api<PermissionRecord[]>(`/roles/${firstRoleId}/permissions`),
    enabled: Boolean(firstRoleId),
  });

  const roleIds = useMemo(() => (roles.data?.items ?? []).map((role) => role.id), [roles.data]);
  const rolePermissionQueries = useQueries({
    queries: roleIds.map((roleId) => ({
      queryKey: ["readiness-role-permission-count", roleId],
      queryFn: () => api<PermissionRecord[]>(`/roles/${roleId}/permissions`),
      enabled: Boolean(roleId),
    })),
  });
  const rolesWithoutPermissions = rolePermissionQueries.filter((q) => q.isSuccess && (q.data?.length ?? 0) === 0).length;

  const dataQualityQueries = useQueries({
    queries: [
      { queryKey: ["readiness-dq", "products"], queryFn: () => listOf<ProductRecord>("/products") },
      { queryKey: ["readiness-dq", "retailers"], queryFn: () => listOf<RetailerRecord>("/retailers") },
      { queryKey: ["readiness-dq", "doctors"], queryFn: () => listOf<DoctorRecord>("/doctors") },
      { queryKey: ["readiness-dq", "practice-locations"], queryFn: () => listOf<PracticeLocationRecord>("/doctor-practice-locations") },
      { queryKey: ["readiness-dq", "employees"], queryFn: () => listOf<EmployeeRecord>("/employees") },
    ],
  });
  const [dqProducts, dqRetailers, dqDoctors, dqPracticeLocations, dqEmployees] = dataQualityQueries;

  const locationSettings = useQuery({ queryKey: ["readiness-location-intelligence-settings"], queryFn: fetchLocationIntelligenceSettings });
  const inventoryQ = useQuery({ queryKey: ["readiness-inventory"], queryFn: () => api<{ product_id: string; current_stock: string | number }[]>("/inventory") });
  const lockSettingsQ = useQuery({ queryKey: ["readiness-lock-settings"], queryFn: () => api<{ office_start_time?: string; attendance_lock_time?: string }>("/attendance/lock-settings") });

  const productsWithoutPrice = (dqProducts.data ?? []).filter((p) => p.current_mrp === null && p.current_ptr === null && p.current_pts === null).length;
  const productsWithStock = (inventoryQ.data ?? []).filter((p) => Number(p.current_stock ?? 0) > 0).length;
  const retailersWithoutTerritory = (dqRetailers.data ?? []).filter((r) => !r.territory_id).length;
  const retailersWithoutBeat = (dqRetailers.data ?? []).filter((r) => !r.beat_id).length;
  // Bug fix: this previously compared against the literal string "verified", which never
  // matches any real status (unverified/gps_verified/manually_verified/disputed) -- every
  // retailer was silently counted as unverified regardless of its actual status.
  const retailersWithoutVerifiedGps = (dqRetailers.data ?? []).filter((r) => !VERIFIED_STATUSES.has(r.location_verification_status ?? "")).length;
  const retailersWithoutCoordinates = (dqRetailers.data ?? []).filter((r) => r.latitude === null || r.longitude === null).length;
  const retailersWithPoorAccuracy = (dqRetailers.data ?? []).filter((r) => r.location_accuracy_meters !== null && Number(r.location_accuracy_meters) > Number(locationSettings.data?.minimum_acceptable_accuracy_meters ?? 100)).length;
  const doctorsWithPracticeLocation = new Set((dqPracticeLocations.data ?? []).map((location) => location.doctor_id));
  const doctorsWithoutPracticeLocation = (dqDoctors.data ?? []).filter((doctor) => !doctorsWithPracticeLocation.has(doctor.id)).length;
  const practiceLocationsWithoutCoordinates = (dqPracticeLocations.data ?? []).filter((location) => location.latitude === null || location.longitude === null).length;
  const practiceLocationsWithoutVerifiedGps = (dqPracticeLocations.data ?? []).filter((location) => !VERIFIED_STATUSES.has(location.location_verification_status ?? "")).length;
  const practiceLocationsWithoutSchedules = (dqPracticeLocations.data ?? []).filter((location) => !location.schedules?.length).length;
  const employeesWithoutManager = (dqEmployees.data ?? []).filter((employee) => !employee.manager_id).length;
  const employeesWithoutTerritory = (dqEmployees.data ?? []).filter((employee) => !employee.territory_id).length;
  const templateHasNoRequiredSections = Boolean(
    template.data &&
      !template.data.require_visit_outcome &&
      !template.data.require_product &&
      !template.data.require_doctor_reference &&
      !template.data.require_prescription
  );

  const isLoading =
    template.isLoading ||
    countQueries.some((q) => q.isLoading) ||
    roles.isLoading ||
    (Boolean(firstRoleId) && firstRolePermissions.isLoading) ||
    dataQualityQueries.some((q) => q.isLoading) ||
    locationSettings.isLoading;

  const activeProductCount = template.data?.active_products.length ?? 0;

  const items: ReadinessItem[] = [
    {
      key: "visit_template",
      label: "Default Visit Template",
      status: template.data ? "ready" : "missing",
      detail: template.data ? `"${template.data.name}" is active and default` : "No active default Visit Template exists",
      configureHref: "/admin/visit-templates",
      configureLabel: "Configure Template",
      blocksVisitCreation: true,
    },
    {
      key: "products",
      label: "Products",
      status: (products.data ?? 0) > 0 ? "ready" : "missing",
      detail: `${products.data ?? 0} products`,
      configureHref: "/admin/masters?master=products",
      configureLabel: "Configure Products",
      blocksVisitCreation: false,
    },
    {
      key: "active_products",
      label: "Active Products",
      status: !template.data ? "not_configured" : activeProductCount > 0 ? "ready" : "missing",
      detail: !template.data ? "Cannot configure products until a default template exists" : `${activeProductCount} active products`,
      configureHref: "/admin/visit-templates",
      configureLabel: "Configure Products",
      blocksVisitCreation: true,
    },
    {
      key: "territories",
      label: "Territories",
      status: (territories.data ?? 0) > 0 ? "ready" : "missing",
      detail: `${territories.data ?? 0} territories`,
      configureHref: "/admin/masters?master=territories",
      configureLabel: "Configure Territories",
      blocksVisitCreation: true,
    },
    {
      key: "beats",
      label: "Beats",
      status: (beats.data ?? 0) > 0 ? "ready" : "warning",
      detail: (beats.data ?? 0) > 0 ? `${beats.data} beats` : "No Beats configured",
      configureHref: "/admin/masters?master=beats",
      configureLabel: "Configure Beats",
      blocksVisitCreation: false,
    },
    {
      key: "retailers",
      label: "Retailers",
      status: (retailers.data ?? 0) > 0 ? "ready" : "missing",
      detail: `${retailers.data ?? 0} retailers`,
      configureHref: "/admin/masters?master=retailers",
      configureLabel: "Configure Retailers",
      blocksVisitCreation: true,
    },
    {
      key: "doctors",
      label: "Doctors",
      status: (doctors.data ?? 0) > 0 ? "ready" : "warning",
      detail: (doctors.data ?? 0) > 0 ? `${doctors.data} doctors` : "No Doctors configured",
      configureHref: "/admin/masters?master=doctors",
      configureLabel: "Configure Doctors",
      blocksVisitCreation: false,
    },
    {
      key: "competitors",
      label: "Competitors",
      status: (competitors.data ?? 0) > 0 ? "ready" : "warning",
      detail: (competitors.data ?? 0) > 0 ? `${competitors.data} competitors` : "No Competitors configured",
      configureHref: "/admin/masters?master=competitors",
      configureLabel: "Configure Competitors",
      blocksVisitCreation: false,
    },
    {
      key: "hospitals",
      label: "Hospitals",
      status: (hospitals.data ?? 0) > 0 ? "ready" : "warning",
      detail: (hospitals.data ?? 0) > 0 ? `${hospitals.data} hospitals` : "No Hospitals configured",
      configureHref: "/admin/masters?master=hospitals",
      configureLabel: "Configure Hospitals",
      blocksVisitCreation: false,
    },
    {
      key: "users",
      label: "Users",
      status: (users.data ?? 0) > 1 ? "ready" : "warning",
      detail: `${users.data ?? 0} users`,
      configureHref: "/admin/users",
      configureLabel: "Configure Users",
      blocksVisitCreation: false,
    },
    {
      key: "roles",
      label: "Roles",
      status: (roles.data?.total ?? 0) > 0 ? "ready" : "not_configured",
      detail: `${roles.data?.total ?? 0} roles`,
      configureHref: "/admin/users?tab=roles",
      configureLabel: "Configure Roles",
      blocksVisitCreation: false,
    },
    {
      key: "permissions",
      label: "Permissions",
      status: (firstRolePermissions.data?.length ?? 0) > 0 ? "ready" : "warning",
      detail: (firstRolePermissions.data?.length ?? 0) > 0 ? "Roles have permissions assigned" : "No permissions assigned to roles yet",
      configureHref: "/admin/users?tab=matrix",
      configureLabel: "Configure Permissions",
      blocksVisitCreation: false,
    },
    {
      key: "product_pricing",
      label: "Product Pricing",
      status: productsWithoutPrice === 0 ? "ready" : "warning",
      detail: productsWithoutPrice === 0 ? "Every product has an active price" : `${productsWithoutPrice} product(s) have no active MRP/PTR/PTS`,
      configureHref: "/admin/product-prices",
      configureLabel: "Set Product Prices",
      blocksVisitCreation: false,
    },
    {
      key: "retailer_territory",
      label: "Retailer Territory Coverage",
      status: retailersWithoutTerritory === 0 ? "ready" : "warning",
      detail: retailersWithoutTerritory === 0 ? "Every retailer has a Territory" : `${retailersWithoutTerritory} retailer(s) have no Territory assigned`,
      configureHref: "/admin/masters?master=retailers",
      configureLabel: "Fix Retailers",
      blocksVisitCreation: false,
    },
    {
      key: "retailer_beat",
      label: "Retailer Beat Coverage",
      status: retailersWithoutBeat === 0 ? "ready" : "warning",
      detail: retailersWithoutBeat === 0 ? "Every retailer has a Beat" : `${retailersWithoutBeat} retailer(s) have no Beat assigned`,
      configureHref: "/admin/masters?master=retailers",
      configureLabel: "Fix Retailers",
      blocksVisitCreation: false,
    },
    {
      key: "retailer_gps",
      label: "Retailer Location Verification",
      status: retailersWithoutVerifiedGps === 0 ? "ready" : "warning",
      detail: retailersWithoutVerifiedGps === 0 ? "Every retailer's location is verified" : `${retailersWithoutVerifiedGps} retailer(s) have unverified GPS`,
      configureHref: "/admin/masters?master=retailers",
      configureLabel: "Fix Retailers",
      blocksVisitCreation: false,
    },
    {
      key: "doctor_practice_location",
      label: "Doctor Practice Locations",
      status: doctorsWithoutPracticeLocation === 0 ? "ready" : "warning",
      detail:
        doctorsWithoutPracticeLocation === 0 ? "Every doctor has a practice location" : `${doctorsWithoutPracticeLocation} doctor(s) have no practice location`,
      configureHref: "/admin/masters?master=doctors",
      configureLabel: "Fix Doctors",
      blocksVisitCreation: false,
    },
    {
      key: "employee_manager",
      label: "Employee Manager Assignment",
      status: employeesWithoutManager === 0 ? "ready" : "warning",
      detail: employeesWithoutManager === 0 ? "Every employee has a manager" : `${employeesWithoutManager} employee(s) have no manager assigned`,
      configureHref: "/admin/users",
      configureLabel: "Fix Employees",
      blocksVisitCreation: false,
    },
    {
      key: "employee_territory",
      label: "Employee Territory Assignment",
      status: employeesWithoutTerritory === 0 ? "ready" : "warning",
      detail: employeesWithoutTerritory === 0 ? "Every employee has a territory" : `${employeesWithoutTerritory} employee(s) have no territory assigned`,
      configureHref: "/admin/users",
      configureLabel: "Fix Employees",
      blocksVisitCreation: false,
    },
    {
      key: "template_required_sections",
      label: "Visit Template Required Sections",
      status: !template.data ? "not_configured" : templateHasNoRequiredSections ? "warning" : "ready",
      detail: !template.data
        ? "Cannot check until a default template exists"
        : templateHasNoRequiredSections
          ? "No section is marked required -- MRs could submit an effectively empty visit"
          : "At least one section is required before submission",
      configureHref: "/admin/visit-templates",
      configureLabel: "Configure Template Rules",
      blocksVisitCreation: false,
    },
    {
      key: "roles_without_permissions",
      label: "Roles Without Permissions",
      status: rolesWithoutPermissions === 0 ? "ready" : "warning",
      detail: rolesWithoutPermissions === 0 ? "Every role has at least one permission" : `${rolesWithoutPermissions} role(s) have zero permissions assigned`,
      configureHref: "/admin/users?tab=matrix",
      configureLabel: "Configure Permissions",
      blocksVisitCreation: false,
    },
    {
      key: "location_intelligence_enabled",
      label: "Location Intelligence",
      status: locationSettings.data?.nearby_suggestions_enabled ? "ready" : "warning",
      detail: locationSettings.data?.nearby_suggestions_enabled ? "Nearby suggestions are enabled" : "Nearby suggestions are turned off for this company -- the Nearby page will tell field staff it's disabled",
      configureHref: "/admin/location-intelligence",
      configureLabel: "Configure Location Intelligence",
      blocksVisitCreation: false,
    },
    {
      key: "postgis_unavailable",
      label: "Spatial Query Engine",
      status: locationSettings.data?.postgis_enabled ? "ready" : "warning",
      detail: locationSettings.data?.postgis_enabled
        ? "PostGIS is enabled -- nearby search uses ST_DWithin/ST_Distance"
        : "PostGIS is not available in this environment. Nearby search uses an indexed bounding-box pre-filter plus an exact server-side Haversine calculation instead -- still fully server-scoped, just not PostGIS. There is no location_point column to backfill in this mode.",
      configureHref: "/admin/location-intelligence",
      configureLabel: "View Location Intelligence",
      blocksVisitCreation: false,
    },
    {
      key: "retailers_without_coordinates",
      label: "Retailers Without GPS Coordinates",
      status: retailersWithoutCoordinates === 0 ? "ready" : "warning",
      detail: retailersWithoutCoordinates === 0 ? "Every retailer has a GPS coordinate on file" : `${retailersWithoutCoordinates} retailer(s) have no latitude/longitude -- they will never appear in Nearby`,
      configureHref: "/admin/masters?master=retailers",
      configureLabel: "Fix Retailers",
      blocksVisitCreation: false,
    },
    {
      key: "retailers_poor_accuracy",
      label: "Retailers With Poor GPS Accuracy",
      status: retailersWithPoorAccuracy === 0 ? "ready" : "warning",
      detail: retailersWithPoorAccuracy === 0 ? "No retailer's last GPS fix is worse than the configured minimum accuracy" : `${retailersWithPoorAccuracy} retailer(s) have a recorded GPS accuracy worse than the configured minimum -- their nearby distance may be unreliable`,
      configureHref: "/admin/masters?master=retailers",
      configureLabel: "Fix Retailers",
      blocksVisitCreation: false,
    },
    {
      key: "practice_locations_without_coordinates",
      label: "Practice Locations Without GPS Coordinates",
      status: practiceLocationsWithoutCoordinates === 0 ? "ready" : "warning",
      detail: practiceLocationsWithoutCoordinates === 0 ? "Every practice location has a GPS coordinate on file" : `${practiceLocationsWithoutCoordinates} practice location(s) have no latitude/longitude -- they will never appear in Nearby`,
      configureHref: "/doctors",
      configureLabel: "Manage Doctor Chambers",
      blocksVisitCreation: false,
    },
    {
      key: "practice_locations_unverified_gps",
      label: "Practice Locations With Unverified GPS",
      status: practiceLocationsWithoutVerifiedGps === 0 ? "ready" : "warning",
      detail: practiceLocationsWithoutVerifiedGps === 0 ? "Every practice location's GPS is verified" : `${practiceLocationsWithoutVerifiedGps} practice location(s) have unverified GPS -- hidden from Medical Representatives by default`,
      configureHref: "/doctors",
      configureLabel: "Manage Doctor Chambers",
      blocksVisitCreation: false,
    },
    {
      key: "practice_locations_without_schedules",
      label: "Practice Locations Without Schedules",
      status: practiceLocationsWithoutSchedules === 0 ? "ready" : "warning",
      detail: practiceLocationsWithoutSchedules === 0 ? "Every practice location has at least one schedule" : `${practiceLocationsWithoutSchedules} practice location(s) have no schedule -- Nearby will show "Schedule not configured" instead of availability for them`,
      configureHref: "/doctors",
      configureLabel: "Manage Doctor Chambers",
      blocksVisitCreation: false,
    },
    {
      key: "company_inventory",
      label: "Company Inventory / Stock",
      status: productsWithStock > 0 ? "ready" : "warning",
      detail: productsWithStock > 0 ? `${productsWithStock} product(s) have live stock available` : "No product stock added yet -- orders & billing require live inventory",
      configureHref: "/stock-statement",
      configureLabel: "Manage Stock Inventory",
      blocksVisitCreation: false,
    },
    {
      key: "hrm_office_timings",
      label: "HRM Office Timings & Lock",
      status: lockSettingsQ.data?.office_start_time ? "ready" : "warning",
      detail: lockSettingsQ.data?.office_start_time
        ? `Office start ${lockSettingsQ.data.office_start_time}, Lock ${lockSettingsQ.data.attendance_lock_time ?? "10:30"} IST`
        : "Configure office hours & attendance lock cutoff",
      configureHref: "/hrm",
      configureLabel: "Configure HRM Timings",
      blocksVisitCreation: false,
    },
  ];

  const blockingIssues = items.filter((item) => item.blocksVisitCreation && item.status !== "ready");
  const overallReady = blockingIssues.length === 0;
  const warningCount = items.filter((item) => item.status === "warning").length;

  return { isLoading, items, overallReady, blockingIssues, warningCount };
}

/** Lightweight readiness check specifically for gating visit creation (Part 10) -- reuses the
 * same underlying data as the full readiness page instead of duplicating queries. */
export function useCanCreateVisit() {
  const readiness = useSystemReadiness();
  return {
    isLoading: readiness.isLoading,
    canCreate: readiness.blockingIssues.length === 0,
    blockingIssues: readiness.blockingIssues,
  };
}
