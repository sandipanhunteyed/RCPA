"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  BarChart3,
  BellRing,
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckSquare,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  Clock,
  Database,
  FileCheck2,
  Files,
  Grid3x3,
  LayoutDashboard,
  LayoutTemplate,
  ListChecks,
  LogOut,
  MapPin,
  MapPinned,
  Menu,
  Search,
  ShieldCheck,
  ShoppingCart,
  Stethoscope,
  Store,
  Swords,
  UserCircle2,
  Users,
  Wallet,
} from "lucide-react";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { logout, me } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/authStore";

const NAV_GROUPS = ["Dashboard", "Configuration", "Masters", "Operations", "Reports", "Administration"];

const nav = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Dashboard" },

  { href: "/admin/company", label: "Company", icon: Building2, group: "Configuration" },
  { href: "/admin/setup-wizard", label: "Setup Wizard", icon: CheckSquare, group: "Configuration" },
  { href: "/admin/system-readiness", label: "System Readiness", icon: CheckSquare, group: "Configuration" },
  { href: "/admin/visit-templates", label: "Visit Templates", icon: ListChecks, group: "Configuration" },
  { href: "/admin/templates", label: "Survey Templates", icon: LayoutTemplate, group: "Configuration", legacy: true },

  { href: "/admin/masters?master=territories", label: "Territories", icon: MapPinned, group: "Masters" },
  { href: "/admin/masters?master=beats", label: "Beats", icon: MapPin, group: "Masters" },
  { href: "/admin/masters?master=retailers", label: "Retailers", icon: Store, group: "Masters" },
  { href: "/admin/masters?master=doctors", label: "Doctors", icon: Stethoscope, group: "Masters" },
  { href: "/admin/masters?master=practice_locations", label: "Practice Locations", icon: MapPin, group: "Masters" },
  { href: "/admin/masters?master=practice_schedules", label: "Practice Schedules", icon: CalendarDays, group: "Masters" },
  { href: "/admin/masters?master=hospitals", label: "Hospitals", icon: Building2, group: "Masters" },
  { href: "/admin/masters?master=products", label: "Products", icon: Database, group: "Masters" },
  { href: "/admin/product-prices", label: "Product Prices", icon: Wallet, group: "Masters", permission: "product_prices.view" },
  { href: "/admin/masters?master=competitors", label: "Competitors", icon: Swords, group: "Masters" },
  { href: "/admin/masters?master=leave_types", label: "Leave Types", icon: CalendarDays, group: "Masters" },
  { href: "/admin/masters?master=holidays", label: "Holidays", icon: CalendarDays, group: "Masters" },

  { href: "/attendance", label: "My Attendance", icon: Clock, group: "Operations" },
  { href: "/admin/attendance", label: "Attendance", icon: Clock, group: "Operations", permission: "attendance.view" },
  { href: "/retailer-visits", label: "Retailer Visits", icon: MapPin, group: "Operations" },
  { href: "/admin/retailer-visit-entries", label: "Retailer Visit Entries", icon: ClipboardList, group: "Operations" },
  { href: "/orders", label: "Orders", icon: ShoppingCart, group: "Operations", permission: "orders.view" },
  { href: "/master-requests", label: "Master Requests", icon: ClipboardList, group: "Operations", permission: "master_requests.create" },
  { href: "/admin/master-requests", label: "Master Requests", icon: ClipboardList, group: "Operations", permission: "master_requests.review" },
  { href: "/leave-requests", label: "Leave Requests", icon: CalendarDays, group: "Operations" },
  { href: "/admin/leave-requests", label: "Leave Approvals", icon: CalendarCheck, group: "Operations", permission: "leave_requests.review" },
  { href: "/survey", label: "Field Survey", icon: FileCheck2, group: "Operations", legacy: true },
  { href: "/admin/survey-entries", label: "Survey Entries", icon: Files, group: "Operations", legacy: true },
  { href: "/notifications", label: "Notifications", icon: BellRing, group: "Operations" },
  { href: "/reminders", label: "Reminders", icon: BellRing, group: "Operations", permission: "reminders.view" },

  { href: "/reports?category=Retailer%20Visit%20Reports", label: "Retailer Visit Reports", icon: BarChart3, group: "Reports", permission: "reports.view" },
  { href: "/reports?category=Product%20Reports", label: "Product Reports", icon: BarChart3, group: "Reports", permission: "reports.view" },
  { href: "/reports?category=Doctor%20Reports", label: "Doctor Reports", icon: BarChart3, group: "Reports", permission: "reports.view" },
  { href: "/reports?category=Competitor%20Reports", label: "Competitor Reports", icon: BarChart3, group: "Reports", permission: "reports.view" },
  { href: "/reports?category=Order%20Reports", label: "Order Reports", icon: BarChart3, group: "Reports", permission: "reports.view" },
  { href: "/reports?category=Attendance%20Reports", label: "Attendance Reports", icon: BarChart3, group: "Reports", permission: "reports.view" },
  { href: "/reports?category=GPS%20Reports", label: "GPS Reports", icon: BarChart3, group: "Reports", permission: "reports.view" },
  { href: "/reports?category=Employee%20Reports", label: "Employee Reports", icon: BarChart3, group: "Reports", permission: "reports.view" },
  { href: "/reports?category=Master%20Data%20Reports", label: "Master Data Reports", icon: BarChart3, group: "Reports", permission: "reports.view" },
  { href: "/reports?category=Survey%20Reports", label: "Legacy Survey Reports", icon: BarChart3, group: "Reports", permission: "reports.view", legacy: true },

  { href: "/admin/users", label: "Users & Employees", icon: Users, group: "Administration" },
  { href: "/admin/users?tab=roles", label: "Roles", icon: ShieldCheck, group: "Administration" },
  { href: "/admin/users?tab=matrix", label: "Permission Matrix", icon: Grid3x3, group: "Administration" },
  { href: "/admin/users?tab=sessions", label: "Sessions", icon: Clock, group: "Administration" },
  { href: "/admin/users?tab=audit-logs", label: "Audit Logs", icon: Files, group: "Administration" },
  { href: "/profile", label: "Profile", icon: UserCircle2, group: "Administration" },
];

function ShellSkeleton() {
  return (
    <div className="grid min-h-screen place-items-center bg-[#f4f8f7] px-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/70 bg-white/90 p-6 shadow-soft">
        <div className="skeleton h-11 w-11" />
        <div className="mt-5 skeleton h-4 w-44" />
        <div className="mt-3 skeleton h-3 w-64" />
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const setUser = useAuthStore((state) => state.setUser);
  const auth = useQuery({ queryKey: ["me"], queryFn: me, retry: false });
  const user = auth.data;
  const isSurveyPage = path === "/survey";
  const [desktopCollapsed, setDesktopCollapsed] = useState(isSurveyPage);
  const visibleNav = useMemo(() => nav.filter((item) => !item.permission || hasPermission(user, item.permission)), [user]);
  const breadcrumb = useMemo(() => {
    const current = visibleNav.find((item) => item.href === path) ?? nav.find((item) => item.href === path);
    if (!current) return ["Workspace"];
    // Collapse to a single crumb when the group and label are the same (e.g. the
    // top-level "Dashboard" item), instead of showing "Dashboard > Dashboard".
    return current.group === current.label ? [current.label] : [current.group, current.label];
  }, [path, visibleNav]);

  useEffect(() => {
    if (auth.data) setUser(auth.data);
    if (auth.isError) router.replace("/login");
  }, [auth.data, auth.isError, router, setUser]);

  useEffect(() => {
    setDesktopCollapsed(isSurveyPage);
  }, [isSurveyPage]);

  if (auth.isLoading) return <ShellSkeleton />;

  return (
    <div className="min-h-screen bg-transparent text-slate-950">
      <aside className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-slate-200 bg-white/92 px-3 py-3 backdrop-blur-xl transition-all lg:flex print:hidden ${desktopCollapsed ? "w-[72px]" : "w-64"}`}>
        <div className="flex shrink-0 items-center justify-between">
          <Link href="/survey" className={`flex items-center rounded-xl bg-brand-900 text-white ${desktopCollapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5"}`}>
            <div className="grid size-8 place-items-center rounded-lg bg-white/15 text-sm font-black">R</div>
            {!desktopCollapsed && (
              <div>
                <p className="text-sm font-black tracking-wide">RCPA CRM</p>
                <p className="text-[11px] text-brand-100">Field survey suite</p>
              </div>
            )}
          </Link>
          <Button
            variant="ghost"
            className={`hidden h-10 w-10 shrink-0 rounded-xl border text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-brand-900 lg:inline-flex ${desktopCollapsed ? "absolute left-[84px] top-4 border-slate-300 bg-white" : "border-transparent bg-transparent"}`}
            onClick={() => setDesktopCollapsed((current) => !current)}
            title={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {desktopCollapsed ? <ChevronsRight size={18} className="text-slate-700" /> : <ChevronsLeft size={18} className="text-slate-700" />}
          </Button>
        </div>
        <div className="mt-5 min-h-0 flex-1 space-y-5 overflow-y-auto pb-4 pr-1">
          {NAV_GROUPS.filter((group) => visibleNav.some((item) => item.group === group)).map((group) => (
            <div key={group}>
              {!desktopCollapsed && <p className="mb-2 px-2 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{group}</p>}
              <div className="space-y-1">
                {visibleNav.filter((item) => item.group === group).map((item) => {
                  const Icon = item.icon;
                  const active = path === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={desktopCollapsed ? item.label : undefined}
                      className={`relative flex items-center rounded-xl text-sm font-bold transition-colors duration-150 ${desktopCollapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3 py-2.5"} ${active ? "text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"}`}
                    >
                      {active && (
                        <motion.div
                          layoutId="sidebar-active-pill"
                          className="absolute inset-0 rounded-xl bg-brand-50"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        />
                      )}
                      <Icon size={18} className="relative" />
                      {!desktopCollapsed && (
                        <span className="relative flex min-w-0 items-center gap-1.5">
                          <span className="truncate">{item.label}</span>
                          {item.legacy && <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-amber-700">Legacy</span>}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </aside>

      <header className={`sticky top-0 z-20 border-b border-slate-200 bg-white/88 backdrop-blur-xl print:hidden ${desktopCollapsed ? "lg:ml-[72px]" : "lg:ml-64"}`}>
        <div className={`flex items-center gap-3 px-4 ${isSurveyPage ? "py-2.5" : "py-3"} lg:px-5`}>
          <Button variant="ghost" className="px-3 lg:hidden"><Menu size={18} /></Button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
              {breadcrumb.map((item, index) => <span key={`${index}-${item}`} className="inline-flex items-center gap-1">{index > 0 && <ChevronRight size={13} />}{item}</span>)}
            </div>
            <h1 className={`truncate font-black tracking-tight text-brand-900 ${isSurveyPage ? "text-base md:text-lg" : "text-lg md:text-2xl"}`}>{breadcrumb.at(-1)}</h1>
          </div>
          <label className="relative hidden w-full max-w-[220px] normal-case tracking-normal xl:block">
            <Search className="absolute left-3 top-2 text-slate-400" size={15} />
            <input className="h-8 pl-9 text-sm" placeholder="Search..." />
          </label>
          <div className="hidden md:block"><NotificationBell /></div>
          <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 shadow-sm sm:flex">
            <div className="grid size-8 place-items-center rounded-lg bg-brand-100 text-xs font-black text-brand-800">{user?.name?.slice(0, 1) ?? "A"}</div>
            <div className="leading-tight">
              <p className="text-xs font-black text-slate-900">{user?.name ?? "Admin"}</p>
              <p className="text-xs text-slate-500">{user?.role ?? "Workspace"}</p>
            </div>
          </div>
          <Button variant="ghost" className="h-8 px-2.5" onClick={logout} title="Logout"><LogOut size={15} /><span className="hidden md:inline">Logout</span></Button>
        </div>
        <nav className="flex gap-2 overflow-x-auto px-4 pb-2 lg:hidden">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = path === item.href;
            return (
              <Link key={item.href} href={item.href} className={`inline-flex min-w-max items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-bold transition-colors duration-150 ${active ? "bg-brand-600 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`}>
                <Icon size={16} /> {item.label}
                {item.legacy && <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide ${active ? "bg-white/20 text-white" : "bg-amber-100 text-amber-700"}`}>Legacy</span>}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className={`px-5 pb-28 print:m-0 print:p-0 ${isSurveyPage ? "py-3" : "py-6"} ${desktopCollapsed ? "lg:ml-[72px]" : "lg:ml-64"} ${isSurveyPage ? "lg:px-5 lg:py-4" : "lg:px-8 lg:py-8"} print:lg:m-0`}>{children}</main>
    </div>
  );
}
