import {
  BarChart3,
  BellRing,
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  Clock,
  Database,
  FileCheck2,
  Files,
  Grid3x3,
  LayoutDashboard,
  LayoutTemplate,
  ListChecks,
  LocateFixed,
  MapPin,
  MapPinned,
  ShieldCheck,
  ShoppingCart,
  Stethoscope,
  Store,
  Swords,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

// Single source of truth for the sidebar, mobile nav, and command palette's static page
// results -- kept as plain data (no components) so it can be imported into non-UI contexts.
export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  group: string;
  /** Backend permission code; item hidden when the user lacks it (existing `hasPermission` gate). */
  permission?: string;
  /** Role-based curation on top of permissions (scope decision #5) -- super_admin always bypasses. */
  roles?: string[];
  legacy?: boolean;
};

export const NAV_GROUP_ORDER = [
  "Dashboard",
  "Field Operations",
  "CRM Data",
  "Territory & Workforce",
  "Configuration",
  "Reports",
  "Administration",
  "Legacy & Custom Survey",
] as const;

const WORKFORCE_ROLES = ["admin", "super_admin", "manager"];
const ADMIN_ROLES = ["admin", "super_admin"];

export const NAV_ITEMS: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Dashboard" },

  { href: "/nearby", label: "Nearby", icon: LocateFixed, group: "Field Operations", permission: "nearby.view" },
  { href: "/retailer-visits", label: "Retailer Visits", icon: MapPin, group: "Field Operations" },
  { href: "/admin/retailer-visit-entries", label: "Retailer Visit Entries", icon: ClipboardList, group: "Field Operations", roles: WORKFORCE_ROLES },
  { href: "/attendance", label: "My Attendance", icon: Clock, group: "Field Operations" },
  { href: "/admin/attendance", label: "Attendance", icon: Clock, group: "Field Operations", permission: "attendance.view" },
  { href: "/orders", label: "Orders", icon: ShoppingCart, group: "Field Operations", permission: "orders.view" },
  { href: "/master-requests", label: "Master Requests", icon: ClipboardList, group: "Field Operations", permission: "master_requests.create" },
  { href: "/admin/master-requests", label: "Review Master Requests", icon: ClipboardList, group: "Field Operations", permission: "master_requests.review" },
  { href: "/leave-requests", label: "Leave Requests", icon: CalendarDays, group: "Field Operations" },
  { href: "/admin/leave-requests", label: "Leave Approvals", icon: CalendarCheck, group: "Field Operations", permission: "leave_requests.review" },
  { href: "/reminders", label: "Reminders", icon: BellRing, group: "Field Operations", permission: "reminders.view" },

  { href: "/admin/masters?master=retailers", label: "Retailers", icon: Store, group: "CRM Data" },
  { href: "/admin/masters?master=doctors", label: "Doctors", icon: Stethoscope, group: "CRM Data" },
  { href: "/admin/masters?master=practice_locations", label: "Practice Locations", icon: MapPin, group: "CRM Data" },
  { href: "/admin/masters?master=hospitals", label: "Hospitals", icon: Building2, group: "CRM Data" },
  { href: "/admin/masters?master=products", label: "Products", icon: Database, group: "CRM Data" },
  { href: "/admin/product-prices", label: "Product Prices", icon: Wallet, group: "CRM Data", permission: "product_prices.view" },
  { href: "/admin/masters?master=competitors", label: "Competitors", icon: Swords, group: "CRM Data" },

  { href: "/admin/masters?master=territories", label: "Territories", icon: MapPinned, group: "Territory & Workforce", roles: WORKFORCE_ROLES },
  { href: "/admin/masters?master=beats", label: "Beats", icon: MapPin, group: "Territory & Workforce", roles: WORKFORCE_ROLES },
  { href: "/admin/users?tab=users", label: "Employees", icon: Users, group: "Territory & Workforce", roles: WORKFORCE_ROLES },
  { href: "/admin/users?tab=hierarchy", label: "Hierarchy", icon: Grid3x3, group: "Territory & Workforce", roles: WORKFORCE_ROLES },

  { href: "/admin/visit-templates", label: "Visit Templates", icon: ListChecks, group: "Configuration", roles: WORKFORCE_ROLES },
  { href: "/admin/templates", label: "Survey Templates", icon: LayoutTemplate, group: "Configuration", roles: WORKFORCE_ROLES, legacy: true },
  { href: "/admin/setup-wizard", label: "Setup Wizard", icon: CheckSquare, group: "Configuration", roles: ADMIN_ROLES },
  { href: "/admin/system-readiness", label: "System Readiness", icon: CheckSquare, group: "Configuration", roles: ADMIN_ROLES },
  { href: "/admin/company", label: "Company Settings", icon: Building2, group: "Configuration", roles: ADMIN_ROLES },
  { href: "/admin/location-intelligence", label: "Location Intelligence", icon: LocateFixed, group: "Configuration", roles: ADMIN_ROLES, permission: "location_intelligence.manage" },

  { href: "/reports", label: "Reports Centre", icon: BarChart3, group: "Reports", permission: "reports.view" },

  { href: "/admin/users?tab=roles", label: "Roles & Permissions", icon: ShieldCheck, group: "Administration", roles: ADMIN_ROLES },
  { href: "/admin/users?tab=matrix", label: "Permission Matrix", icon: Grid3x3, group: "Administration", roles: ADMIN_ROLES },
  { href: "/admin/users?tab=sessions", label: "Sessions & Security", icon: Clock, group: "Administration", roles: ADMIN_ROLES },
  { href: "/admin/users?tab=audit-logs", label: "Audit Logs", icon: Files, group: "Administration", roles: ADMIN_ROLES, permission: "audit_logs.view" },

  { href: "/survey", label: "Field Survey", icon: FileCheck2, group: "Legacy & Custom Survey", legacy: true },
  { href: "/admin/survey-entries", label: "Survey Entries", icon: Files, group: "Legacy & Custom Survey", legacy: true },
];

export type NavPage = { href: string; label: string; group: string; permission?: string };

export const NAV_PAGES: NavPage[] = NAV_ITEMS.map(({ href, label, group, permission }) => ({ href, label, group, permission }));

/** Splits a nav href into its pathname and query params so active-route matching can compare
 * both -- `usePathname()` alone can't distinguish `/admin/masters?master=retailers` from
 * `?master=doctors`, which is what caused the breadcrumb to fall back to "Workspace" before. */
export function parseNavHref(href: string) {
  const [pathname, query = ""] = href.split("?");
  return { pathname, params: new URLSearchParams(query) };
}

export function isNavItemActive(href: string, currentPathname: string, currentSearchParams: URLSearchParams) {
  const { pathname, params } = parseNavHref(href);
  if (pathname !== currentPathname) return false;
  for (const [key, value] of params.entries()) {
    if (currentSearchParams.get(key) !== value) return false;
  }
  return true;
}

export function isRoleAllowed(role: string | undefined, roles: string[] | undefined) {
  if (!roles) return true;
  if (!role) return false;
  return role === "super_admin" || roles.includes(role);
}
