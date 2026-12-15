import {
  BarChart3,
  BellRing,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  FileText,
  Layers,
  LayoutDashboard,
  MapPin,
  Megaphone,
  Receipt,
  ShoppingCart,
  Stethoscope,
  Target,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  group: string;
  permission?: string;
  roles?: string[];
  legacy?: boolean;
};

export const NAV_GROUP_ORDER = [
  "Core",
  "HRM",
  "Billing & Stock",
  "Masters & Setup",
  "Settings & Administration",
] as const;

const WORKFORCE_ROLES = ["admin", "super_admin", "manager"];
const ADMIN_ROLES = ["admin", "super_admin"];

export const NAV_ITEMS: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Core" },
  { href: "/tour-plans", label: "Tour Plans (MTP / STP)", icon: CalendarDays, group: "Core" },
  { href: "/dcr", label: "Daily Call Report (DCR)", icon: ClipboardList, group: "Core" },
  { href: "/doctors", label: "Doctor Core", icon: Stethoscope, group: "Core" },
  { href: "/camps", label: "Campaign Doctor", icon: ClipboardList, group: "Core" },
  { href: "/doctor-brf", label: "Doctor BRF", icon: FileText, group: "Core" },
  { href: "/retailer-visits", label: "Retailer Visits", icon: MapPin, group: "Core" },
  { href: "/admin/retailer-visit-entries", label: "Submitted Visits", icon: ClipboardList, group: "Core", roles: WORKFORCE_ROLES },
  { href: "/nearby", label: "Nearby Locations", icon: MapPin, group: "Core", permission: "nearby.view" },
  { href: "/master-requests", label: "Master Requests", icon: ClipboardList, group: "Core", permission: "master_requests.view_own" },
  { href: "/advertisements", label: "Advertisements", icon: Megaphone, group: "Core", roles: ADMIN_ROLES },

  { href: "/hrm", label: "HRM Portal", icon: Briefcase, group: "HRM", roles: WORKFORCE_ROLES },
  { href: "/attendance", label: "My Attendance", icon: Clock, group: "HRM" },
  { href: "/admin/attendance", label: "Attendance & Lock", icon: Clock, group: "HRM", permission: "attendance.view" },
  { href: "/leave-requests", label: "Leave Requests", icon: CalendarDays, group: "HRM" },
  { href: "/admin/leave-requests", label: "Leave Approvals", icon: CalendarCheck, group: "HRM", permission: "leave_requests.review" },
  { href: "/ta-expenses", label: "TA / Expenses", icon: Receipt, group: "HRM" },
  { href: "/ta-expenses?tab=approvals", label: "TA Approvals", icon: CalendarCheck, group: "HRM", roles: WORKFORCE_ROLES },
  { href: "/reminders", label: "Reminders", icon: BellRing, group: "HRM", permission: "reminders.view" },
  { href: "/admin/users?tab=users", label: "Employees", icon: Users, group: "HRM", roles: WORKFORCE_ROLES },

  { href: "/party-billing", label: "Party Monthly Billing", icon: Receipt, group: "Billing & Stock", roles: WORKFORCE_ROLES },
  { href: "/mr-targets", label: "MR Targets", icon: Target, group: "Billing & Stock" },
  { href: "/stock-statement", label: "Stock Statement", icon: FileSpreadsheet, group: "Billing & Stock", roles: WORKFORCE_ROLES },
  { href: "/orders", label: "Orders", icon: ShoppingCart, group: "Billing & Stock", permission: "orders.view" },
  { href: "/reports", label: "Reports", icon: BarChart3, group: "Billing & Stock", permission: "reports.view" },

  { href: "/admin/masters", label: "Masters", icon: Layers, group: "Masters & Setup", roles: WORKFORCE_ROLES },
  { href: "/admin/master-requests", label: "Master Approvals", icon: ClipboardList, group: "Masters & Setup", permission: "master_requests.review" },
  { href: "/admin/product-prices", label: "Product Prices", icon: Wallet, group: "Masters & Setup", roles: WORKFORCE_ROLES },
  { href: "/admin/location-intelligence", label: "Location Intelligence", icon: MapPin, group: "Masters & Setup", permission: "location_intelligence.manage" },
  { href: "/admin/visit-templates", label: "Visit Templates", icon: FileText, group: "Masters & Setup", roles: ADMIN_ROLES },
  { href: "/admin/setup-wizard", label: "Setup Wizard", icon: Layers, group: "Masters & Setup", roles: ADMIN_ROLES },
  { href: "/admin/system-readiness", label: "System Readiness", icon: BarChart3, group: "Masters & Setup", roles: ADMIN_ROLES },

  { href: "/admin/company", label: "Company Settings", icon: Building2, group: "Settings & Administration", roles: ADMIN_ROLES },
  { href: "/admin/users?tab=users", label: "Employee Management", icon: Users, group: "Settings & Administration", roles: ADMIN_ROLES },
  { href: "/admin/roles-permissions", label: "Roles & Permissions", icon: Users, group: "Settings & Administration", roles: ADMIN_ROLES },
  { href: "/admin/users?tab=hierarchy", label: "Reporting Hierarchy", icon: Users, group: "Settings & Administration", roles: ADMIN_ROLES },
  { href: "/admin/users?tab=audit", label: "Audit Logs", icon: FileText, group: "Settings & Administration", roles: ADMIN_ROLES },
  { href: "/admin/tenants", label: "Tenant Management", icon: Building2, group: "Settings & Administration", roles: ["super_admin"] },
];

export function parseNavHref(href: string): { pathname: string; params: URLSearchParams } {
  const [pathname, query = ""] = href.split("?");
  return { pathname, params: new URLSearchParams(query) };
}

export function isNavItemActive(
  href: string,
  currentPathname: string,
  currentParams: URLSearchParams,
): boolean {
  const { pathname, params } = parseNavHref(href);
  if (pathname !== currentPathname) return false;
  for (const [k, v] of params.entries()) {
    if (currentParams.get(k) !== v) return false;
  }
  return true;
}

export function isRoleAllowed(roleCode: string | undefined, allowedRoles?: string[]): boolean {
  if (!allowedRoles || allowedRoles.length === 0) return true;
  if (roleCode === "super_admin") return true;
  if (!roleCode) return false;
  return allowedRoles.includes(roleCode);
}

export type NavPage = {
  href: string;
  label: string;
  group: string;
  permission?: string;
  roles?: string[];
};

export const NAV_PAGES: NavPage[] = NAV_ITEMS.map(({ href, label, group, permission, roles }) => ({
  href,
  label,
  group,
  permission,
  roles,
}));

export function isNavItemVisible(
  item: NavItem,
  roleCode: string | undefined,
  permissions: string[],
): boolean {
  if (item.permission && !permissions.includes(item.permission)) {
    return false;
  }
  return isRoleAllowed(roleCode, item.roles);
}
