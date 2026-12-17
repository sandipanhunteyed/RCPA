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
  QrCode,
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
  module?: string;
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
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Core", module: "dashboard" },
  { href: "/tour-plans", label: "Tour Plans (MTP / STP)", icon: CalendarDays, group: "Core", module: "mtp" },
  { href: "/dcr", label: "Daily Call Report (DCR)", icon: ClipboardList, group: "Core", module: "dcr" },
  { href: "/doctors", label: "Doctors", icon: Stethoscope, group: "Core", module: "doctors", permission: "doctors.view" },
  { href: "/doctor-visits", label: "Doctor Visits", icon: Stethoscope, group: "Core", module: "doctor_visits" },
  { href: "/retailer-visits", label: "Retailer Visits", icon: MapPin, group: "Core", module: "rcpa" },
  { href: "/stockist-visits", label: "Stockist Visits", icon: Briefcase, group: "Core", module: "rcpa" },
  { href: "/camps", label: "OPD Camps", icon: ClipboardList, group: "Core", module: "doctor_visits" },
  { href: "/meetings", label: "Meetings", icon: Users, group: "Core", module: "doctor_visits" },
  { href: "/doctor-brf", label: "Doctor BRF", icon: FileText, group: "Core", module: "doctor_visits" },
  { href: "/admin/retailer-visit-entries", label: "Submitted Visits", icon: ClipboardList, group: "Core", module: "rcpa", roles: WORKFORCE_ROLES },
  { href: "/nearby", label: "Nearby Locations", icon: MapPin, group: "Core", module: "gps_tracking", permission: "nearby.view" },
  { href: "/master-requests", label: "Master Requests", icon: ClipboardList, group: "Core", module: "doctors", permission: "master_requests.view_own" },
  { href: "/campaign-qr", label: "Campaign QR", icon: QrCode, group: "Core" },
  { href: "/advertisements", label: "Advertisements", icon: Megaphone, group: "Core", roles: ADMIN_ROLES },

  { href: "/hrm", label: "HRM Portal", icon: Briefcase, group: "HRM", module: "attendance", roles: WORKFORCE_ROLES },
  { href: "/attendance", label: "My Attendance", icon: Clock, group: "HRM", module: "attendance" },
  { href: "/admin/attendance", label: "Attendance & Lock", icon: Clock, group: "HRM", module: "attendance", roles: WORKFORCE_ROLES },
  { href: "/leave-requests", label: "Leave Requests", icon: CalendarDays, group: "HRM", module: "leave_requests" },
  { href: "/admin/leave-requests", label: "Leave Approvals", icon: CalendarCheck, group: "HRM", module: "leave_requests", permission: "leave_requests.review" },
  { href: "/ta-expenses", label: "TA / Expenses", icon: Receipt, group: "HRM", module: "ta_expenses" },
  { href: "/ta-expenses?tab=approvals", label: "TA Approvals", icon: CalendarCheck, group: "HRM", module: "ta_expenses", roles: WORKFORCE_ROLES },
  { href: "/reminders", label: "Reminders", icon: BellRing, group: "HRM", module: "notifications", permission: "reminders.view" },
  { href: "/admin/users?tab=users", label: "Employees", icon: Users, group: "HRM", module: "users", roles: WORKFORCE_ROLES },

  { href: "/party-billing", label: "Party Monthly Billing", icon: Receipt, group: "Billing & Stock", module: "orders", roles: WORKFORCE_ROLES },
  { href: "/mr-targets", label: "MR Targets", icon: Target, group: "Billing & Stock", module: "mr_targets" },
  { href: "/stock-statement", label: "SSS (Stock & Sales)", icon: FileSpreadsheet, group: "Billing & Stock", module: "stock_statement", roles: WORKFORCE_ROLES },
  { href: "/orders", label: "Orders", icon: ShoppingCart, group: "Billing & Stock", module: "orders", permission: "orders.view" },
  { href: "/reports", label: "Reports", icon: BarChart3, group: "Billing & Stock", module: "reports", permission: "reports.view" },

  { href: "/admin/masters", label: "Masters", icon: Layers, group: "Masters & Setup", roles: WORKFORCE_ROLES },
  { href: "/admin/master-requests", label: "Master Approvals", icon: ClipboardList, group: "Masters & Setup", module: "doctors", permission: "master_requests.review" },
  { href: "/admin/product-prices", label: "Product Prices", icon: Wallet, group: "Masters & Setup", module: "products", roles: WORKFORCE_ROLES },
  { href: "/admin/location-intelligence", label: "Location Intelligence", icon: MapPin, group: "Masters & Setup", module: "gps_tracking", permission: "location_intelligence.manage" },
  { href: "/admin/visit-templates", label: "Visit Templates", icon: FileText, group: "Masters & Setup", module: "settings", roles: ADMIN_ROLES },
  { href: "/admin/setup-wizard", label: "Setup Wizard", icon: Layers, group: "Masters & Setup", module: "settings", roles: ADMIN_ROLES },
  { href: "/admin/system-readiness", label: "System Readiness", icon: BarChart3, group: "Masters & Setup", module: "settings", roles: ADMIN_ROLES },

  { href: "/admin/company", label: "Company Settings", icon: Building2, group: "Settings & Administration", roles: ADMIN_ROLES },
  { href: "/admin/users?tab=users", label: "Employee Management", icon: Users, group: "Settings & Administration", module: "users", roles: ADMIN_ROLES },
  { href: "/admin/roles-permissions", label: "Roles & Permissions", icon: Users, group: "Settings & Administration", roles: ADMIN_ROLES },
  { href: "/admin/users?tab=hierarchy", label: "Reporting Hierarchy", icon: Users, group: "Settings & Administration", module: "users", roles: ADMIN_ROLES },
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
