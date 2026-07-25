"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import { api, pageUrl } from "@/lib/api";
import { fetchDefaultVisitTemplate } from "@/lib/visitTemplateApi";
import type { Page } from "@/types/master";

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

type RoleRecord = { id: string; name: string };
type PermissionRecord = { id: string; code: string };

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
    queryFn: () => api<Page<RoleRecord>>(pageUrl("/roles", { size: 5 })),
  });
  const firstRoleId = roles.data?.items[0]?.id;
  const firstRolePermissions = useQuery({
    queryKey: ["readiness-role-permissions", firstRoleId],
    queryFn: () => api<PermissionRecord[]>(`/roles/${firstRoleId}/permissions`),
    enabled: Boolean(firstRoleId),
  });

  const isLoading =
    template.isLoading || countQueries.some((q) => q.isLoading) || roles.isLoading || (Boolean(firstRoleId) && firstRolePermissions.isLoading);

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
      configureHref: "/master-requests",
      configureLabel: "Request New Beat",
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
