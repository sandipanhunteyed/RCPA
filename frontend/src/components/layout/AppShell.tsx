"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  Clock,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MoreHorizontal,
  ShoppingCart,
  Settings,
  UserCircle2,
  X,
} from "lucide-react";
import { captureLocation } from "@/lib/geo";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { CampaignOverlay } from "@/components/campaigns/CampaignOverlay";
import { CommandPalette } from "@/components/shared/CommandPalette";
import { OfflineSyncBadge } from "@/components/shared/OfflineSyncBadge";
import { ThemeToggle } from "@/components/shared/ThemeToggle";
import { logout, me } from "@/lib/auth";
import { api } from "@/lib/api";
import { hasPermission } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/authStore";
import { NAV_GROUP_ORDER, NAV_ITEMS, isNavItemActive, isRoleAllowed, type NavItem } from "@/components/layout/navConfig";
import type { UserMe } from "@/types/auth";

const EXPANDED_GROUPS_KEY = "rcpa-nav-expanded-groups-v2";
const NAV_SCROLL_KEY = "rcpa-nav-scroll-top";

function ShellSkeleton() {
  return (
    <div className="grid min-h-screen place-items-center bg-surface-app px-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/70 bg-white/90 p-6 shadow-soft dark:border-line dark:bg-surface">
        <div className="skeleton h-11 w-11" />
        <div className="mt-5 skeleton h-4 w-44" />
        <div className="mt-3 skeleton h-3 w-64" />
      </div>
    </div>
  );
}

function loadExpandedGroups(): Set<string> {
  if (typeof window === "undefined") return new Set(NAV_GROUP_ORDER);
  try {
    const raw = window.localStorage.getItem(EXPANDED_GROUPS_KEY);
    if (!raw) return new Set(NAV_GROUP_ORDER);
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set(NAV_GROUP_ORDER);
  }
}

function saveExpandedGroups(groups: Set<string>) {
  window.localStorage.setItem(EXPANDED_GROUPS_KEY, JSON.stringify(Array.from(groups)));
}

function isModuleAllowed(user: UserMe | undefined, moduleKey?: string) {
  if (!moduleKey) return true;
  if (!user || user.role === "super_admin") return true;
  if (!user.enabled_modules || user.enabled_modules.length === 0) return true;
  return user.enabled_modules.includes(moduleKey);
}

function visibleNavFor(user: UserMe | undefined) {
  return NAV_ITEMS.filter(
    (item) =>
      isRoleAllowed(user?.role, item.roles) &&
      isModuleAllowed(user, item.module) &&
      (!item.permission || hasPermission(user, item.permission)),
  );
}

function ProfileMenu({ user, onNavigate }: { user?: UserMe; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 shadow-sm transition hover:border-brand-200 dark:border-line dark:bg-surface"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <div className="grid size-8 place-items-center rounded-lg bg-brand-100 text-xs font-black text-brand-800 dark:bg-brand-900/60 dark:text-brand-200">{user?.name?.slice(0, 1) ?? "A"}</div>
        <div className="hidden text-left leading-tight sm:block">
          <p className="text-xs font-black text-slate-900 dark:text-ink-primary">{user?.name ?? "Admin"}</p>
          <p className="text-xs text-slate-500 dark:text-ink-muted">{user?.role ?? "Workspace"}</p>
        </div>
        <ChevronDown size={14} className="hidden text-slate-400 sm:block" />
      </button>
      {open && (
        <>
          <button type="button" className="fixed inset-0 z-40 cursor-default" aria-hidden onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-elevated dark:border-line dark:bg-surface-elevated">
            <div className="border-b border-slate-100 px-3 py-2 dark:border-line">
              <p className="truncate text-sm font-black text-slate-900 dark:text-ink-primary">{user?.name ?? "Admin"}</p>
              <p className="truncate text-xs text-slate-500 dark:text-ink-muted">{user?.email}</p>
            </div>
            <div className="py-1">
              <Link href="/profile" onClick={() => { setOpen(false); onNavigate(); }} role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 dark:text-ink-secondary dark:hover:bg-surface-muted">
                <UserCircle2 size={16} /> My Profile
              </Link>
              <Link href="/attendance" onClick={() => { setOpen(false); onNavigate(); }} role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 dark:text-ink-secondary dark:hover:bg-surface-muted">
                <Clock size={16} /> My Attendance
              </Link>
              <Link href="/admin/company" onClick={() => { setOpen(false); onNavigate(); }} role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 dark:text-ink-secondary dark:hover:bg-surface-muted">
                <Settings size={16} /> Settings
              </Link>
            </div>
            <div className="border-t border-slate-100 px-3 py-2 dark:border-line">
              <p className="mb-1.5 text-[10px] font-black uppercase tracking-wide text-slate-400">Theme</p>
              <ThemeToggle />
            </div>
            <div className="border-t border-slate-100 pt-1 dark:border-line">
              <button type="button" role="menuitem" onClick={logout} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40">
                <LogOut size={16} /> Logout
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function MobileMoreSheet({ open, onClose, items }: { open: boolean; onClose: () => void; items: NavItem[] }) {
  if (!open) return null;
  const byGroup = NAV_GROUP_ORDER.map((group) => ({ group, items: items.filter((item) => item.group === group) })).filter((entry) => entry.items.length);
  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <button type="button" className="absolute inset-0 bg-slate-950/40 dark:bg-black/60" aria-label="Close menu" onClick={onClose} />
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-2xl border-t border-slate-200 bg-white p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-elevated dark:border-line dark:bg-surface-elevated"
      >
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-black text-slate-900 dark:text-ink-primary">More</p>
          <button type="button" onClick={onClose} aria-label="Close menu" className="grid size-9 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-surface-muted"><X size={16} /></button>
        </div>
        <div className="space-y-4">
          {byGroup.map(({ group, items: groupItems }) => (
            <div key={group}>
              <p className="mb-1.5 px-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">{group}</p>
              <div className="grid grid-cols-2 gap-2">
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link key={item.href} href={item.href} onClick={onClose} className="flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5 text-sm font-bold text-slate-700 dark:border-line dark:bg-surface-muted dark:text-ink-secondary">
                      <Icon size={16} className="shrink-0 text-slate-400" /> <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const setUser = useAuthStore((state) => state.setUser);
  const auth = useQuery({ queryKey: ["me"], queryFn: me, retry: false });
  const user = auth.data;
  const company = useQuery({
    queryKey: ["company", user?.company_id],
    queryFn: () =>
      api<{
        id: string;
        name: string;
        logo_url?: string | null;
        brand_tagline?: string | null;
        primary_color?: string | null;
      }>(`/companies/${user!.company_id}`),
    enabled: Boolean(user?.company_id),
  });
  const isSurveyPage = path === "/survey";
  const [desktopCollapsed, setDesktopCollapsed] = useState(isSurveyPage);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => loadExpandedGroups());
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [liveGps, setLiveGps] = useState<{ lat: number; lng: number; address?: string } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<"checking" | "ready" | "prompt">("checking");
  const navScrollRef = useRef<HTMLDivElement | null>(null);

  async function requestLiveGps() {
    setGpsStatus("checking");
    try {
      const pos = await captureLocation();
      let addr: string | undefined;
      try {
        const rev = await api<{ address?: string | null }>(
          `/geofence/reverse-geocode?lat=${encodeURIComponent(pos.latitude)}&lon=${encodeURIComponent(pos.longitude)}`
        );
        if (rev.address) addr = rev.address;
      } catch {
        // ignore reverse geocode errors
      }
      const next = { lat: pos.latitude, lng: pos.longitude, address: addr };
      setLiveGps(next);
      setGpsStatus("ready");
      try {
        window.sessionStorage.setItem("rcpa-live-gps", JSON.stringify(next));
      } catch {
        // ignore
      }
    } catch {
      setGpsStatus("prompt");
    }
  }

  useEffect(() => {
    if (!user) return;
    try {
      const cached = window.sessionStorage.getItem("rcpa-live-gps");
      if (cached) {
        setLiveGps(JSON.parse(cached) as { lat: number; lng: number; address?: string });
        setGpsStatus("ready");
        return;
      }
    } catch {
      // ignore
    }
    void requestLiveGps();
  }, [user]);

  const lastTrackedPathRef = useRef<string>("");
  useEffect(() => {
    if (!user || !path) return;
    if (lastTrackedPathRef.current === path) return;
    lastTrackedPathRef.current = path;
    void api("/audit-logs/client-event", {
      method: "POST",
      body: JSON.stringify({
        module: "navigation",
        action: "page.viewed",
        entity_label: path,
        description: `Opened page ${path}`,
        route: path,
      }),
    }).catch(() => undefined);
  }, [user, path]);

  useEffect(() => {
    if (!user) return;
    let lastClickKey = "";
    let lastClickAt = 0;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const el = target?.closest("button, a") as HTMLElement | null;
      if (!el) return;
      const rawLabel = (el.getAttribute("aria-label") || el.innerText || "").replace(/\s+/g, " ").trim();
      if (!rawLabel || rawLabel.length > 100) return;
      const key = `${path}::${rawLabel}`;
      const now = Date.now();
      if (key === lastClickKey && now - lastClickAt < 500) return;
      lastClickKey = key;
      lastClickAt = now;
      void api("/audit-logs/client-event", {
        method: "POST",
        body: JSON.stringify({
          module: "navigation",
          action: "ui.click",
          entity_label: rawLabel.slice(0, 120),
          description: `Clicked "${rawLabel.slice(0, 80)}" on ${path}`,
          route: path,
        }),
      }).catch(() => undefined);
    };
    document.addEventListener("click", onDocClick, { capture: true });
    return () => document.removeEventListener("click", onDocClick, { capture: true });
  }, [user, path]);

  useLayoutEffect(() => {
    if (auth.isLoading) return;
    const el = navScrollRef.current;
    if (!el) return;
    try {
      const saved = window.sessionStorage.getItem(NAV_SCROLL_KEY);
      if (saved !== null) {
        el.scrollTop = Number(saved) || 0;
      }
    } catch {
      // ignore storage errors
    }
  }, [auth.isLoading, path]);

  const visibleNav = useMemo(() => visibleNavFor(user), [user]);
  const activeItem = useMemo(() => visibleNav.find((item) => isNavItemActive(item.href, path, searchParams)) ?? NAV_ITEMS.find((item) => isNavItemActive(item.href, path, searchParams)), [path, searchParams, visibleNav]);
  const breadcrumb = useMemo(() => {
    if (!activeItem) return ["Workspace"];
    return activeItem.group === activeItem.label ? [activeItem.label] : [activeItem.group, activeItem.label];
  }, [activeItem]);

  useEffect(() => {
    if (auth.data) setUser(auth.data);
    if (auth.isError) router.replace("/login");
  }, [auth.data, auth.isError, router, setUser]);

  useEffect(() => {
    setDesktopCollapsed(isSurveyPage);
  }, [isSurveyPage]);

  useEffect(() => {
    if (!activeItem) return;
    setExpandedGroups((current) => {
      if (current.has(activeItem.group)) return current;
      const next = new Set(current).add(activeItem.group);
      saveExpandedGroups(next);
      return next;
    });
  }, [activeItem]);

  function toggleGroup(group: string) {
    setExpandedGroups((current) => {
      const next = new Set(current);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      saveExpandedGroups(next);
      return next;
    });
  }

  const canOrders = hasPermission(user, "orders.view");
  const canMasterRequests = hasPermission(user, "master_requests.create") || hasPermission(user, "master_requests.review");
  const mobileTabs = useMemo(() => {
    const tabs = [
      { href: "/admin/dashboard", label: "Home", icon: LayoutDashboard },
      { href: "/visits", label: "Visits", icon: NAV_ITEMS.find((item) => item.href === "/visits")?.icon ?? MapPin },
      { href: "/attendance", label: "Attendance", icon: Clock },
    ];
    if (canOrders) tabs.push({ href: "/orders", label: "Orders", icon: ShoppingCart });
    else if (canMasterRequests) tabs.push({ href: "/master-requests", label: "Requests", icon: NAV_ITEMS.find((item) => item.href === "/master-requests")?.icon ?? ClipboardList });
    return tabs;
  }, [canOrders, canMasterRequests]);

  const matchedRoute = useMemo(() => NAV_ITEMS.find((item) => isNavItemActive(item.href, path, searchParams)), [path, searchParams]);
  const routeAllowed = useMemo(() => {
    if (!user || !matchedRoute) return true;
    if (!isRoleAllowed(user.role, matchedRoute.roles)) return false;
    if (!isModuleAllowed(user, matchedRoute.module)) return false;
    if (matchedRoute.permission && !hasPermission(user, matchedRoute.permission)) return false;
    return true;
  }, [matchedRoute, user]);

  if (auth.isLoading) return <ShellSkeleton />;

  return (
    <div className="min-h-screen bg-transparent text-slate-950 lg:flex">
      <aside className={`hidden shrink-0 flex-col border-r border-slate-200 bg-white px-3 py-3 transition-all duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen print:hidden dark:border-slate-300 dark:bg-slate-50 ${desktopCollapsed ? "w-16" : "w-64"}`}>
        <div className={`flex shrink-0 items-center ${desktopCollapsed ? "flex-col gap-2" : "justify-between gap-2"}`}>
          <Link
            href="/admin/dashboard"
            title={`${company.data?.name || "RCPA CRM"}${company.data?.brand_tagline ? ` — ${company.data.brand_tagline}` : ""}`}
            className={`flex min-w-0 flex-1 items-center rounded-xl transition ${
              company.data?.logo_url
                ? desktopCollapsed
                  ? "justify-center border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-300 dark:bg-slate-100"
                  : "gap-2.5 border border-slate-200 bg-white px-2.5 py-2 shadow-sm hover:border-slate-300 dark:border-slate-300 dark:bg-slate-100"
                : desktopCollapsed
                  ? "justify-center p-1.5 text-white"
                  : "gap-2.5 px-2.5 py-2 text-white"
            }`}
            style={
              company.data?.logo_url
                ? { borderLeftColor: company.data?.primary_color || "#2563EB", borderLeftWidth: desktopCollapsed ? undefined : "3px" }
                : { backgroundColor: company.data?.primary_color || "#2563EB" }
            }
          >
            {company.data?.logo_url ? (
              <>
                <div className={`flex shrink-0 items-center justify-center rounded-md bg-white ${desktopCollapsed ? "h-8 w-8 p-0.5" : "h-9 w-16 px-1 py-0.5"}`}>
                  <img
                    src={company.data.logo_url}
                    alt={company.data.name}
                    className="h-full w-full object-contain"
                  />
                </div>
                {!desktopCollapsed && (
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold tracking-tight text-slate-900">{company.data?.name || "RCPA CRM"}</p>
                    <p className="truncate text-[11px] text-slate-500">{company.data?.brand_tagline || "Field survey suite"}</p>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="grid size-9 shrink-0 place-items-center rounded-md bg-white/15 text-sm font-bold">
                  {(company.data?.name || "R").slice(0, 1).toUpperCase()}
                </div>
                {!desktopCollapsed && (
                  <div className="w-full min-w-0">
                    <p className="truncate text-sm font-bold tracking-wide">{company.data?.name || "RCPA CRM"}</p>
                    <p className="truncate text-[11px] text-white/80">{company.data?.brand_tagline || "Field survey suite"}</p>
                  </div>
                )}
              </>
            )}
          </Link>
          <button
            type="button"
            className="hidden h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-600 lg:grid"
            onClick={() => setDesktopCollapsed((current) => !current)}
            title={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {desktopCollapsed ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
          </button>
        </div>
        <div
          ref={navScrollRef}
          onScroll={(e) => {
            try {
              window.sessionStorage.setItem(NAV_SCROLL_KEY, String(e.currentTarget.scrollTop));
            } catch {
              // ignore storage errors
            }
          }}
          className="mt-5 min-h-0 flex-1 space-y-1 overflow-y-auto pb-4 pr-1"
        >
          {NAV_GROUP_ORDER.filter((group) => visibleNav.some((item) => item.group === group)).map((group) => {
            const groupItems = visibleNav.filter((item) => item.group === group);
            const isSingle = groupItems.length === 1 && groupItems[0].label === group;
            const expanded = desktopCollapsed || isSingle || expandedGroups.has(group);
            return (
              <div key={group} className="pb-1">
                {!desktopCollapsed && !isSingle && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group)}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 hover:text-slate-600 dark:hover:text-ink-secondary"
                    aria-expanded={expanded}
                  >
                    {group}
                    <ChevronDown size={12} className={`transition-transform ${expanded ? "" : "-rotate-90"}`} />
                  </button>
                )}
                {expanded && (
                  <div className="space-y-1">
                    {groupItems.map((item) => {
                      const Icon = item.icon;
                      const active = activeItem?.href === item.href;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          title={desktopCollapsed ? item.label : undefined}
                          className={`relative flex items-center rounded-lg text-sm font-medium transition-colors duration-100 ${desktopCollapsed ? "justify-center px-0 py-3" : "gap-3 px-4 py-3"} ${active ? "border-l-[3px] border-brand-600 bg-brand-50 font-semibold text-brand-700 dark:bg-brand-50 dark:text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-600 dark:hover:bg-slate-100 dark:hover:text-slate-900"}`}
                        >
                          <Icon size={20} strokeWidth={1.5} className="relative shrink-0" />
                          {!desktopCollapsed && (
                            <span className="relative flex min-w-0 items-center gap-1.5">
                              <span className="truncate">{item.label}</span>
                              {item.legacy && <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">Legacy</span>}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 h-16 border-b border-slate-200 bg-white/95 backdrop-blur print:hidden dark:border-slate-300 dark:bg-slate-50/95">
          <div className="flex h-full items-center gap-3 px-4 lg:px-6">
            <Button variant="ghost" className="px-3 lg:hidden" onClick={() => setMobileMoreOpen(true)} aria-label="Open menu"><Menu size={20} /></Button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {breadcrumb.map((item, index) => <span key={`${index}-${item}`} className="inline-flex items-center gap-1.5">{index > 0 && <ChevronRight size={13} className="text-slate-400" />}{item}</span>)}
              </div>
            </div>
            <CommandPalette user={user} />
            {gpsStatus === "ready" && liveGps ? (
              <span
                title={liveGps.address || `${liveGps.lat.toFixed(5)}, ${liveGps.lng.toFixed(5)}`}
                className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
              >
                <MapPin size={12} />
                <span className="max-w-[160px] truncate">{liveGps.address || "Live GPS Active"}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void requestLiveGps()}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
              >
                <MapPin size={12} />
                <span>{gpsStatus === "checking" ? "Locating..." : "Enable GPS"}</span>
              </button>
            )}
            <OfflineSyncBadge />
            <div className="shrink-0"><NotificationBell /></div>
            <div className="hidden lg:block"><ThemeToggle compact /></div>
            <ProfileMenu user={user} onNavigate={() => setMobileMoreOpen(false)} />
          </div>
        </header>
        <main className={`flex-1 px-4 pb-28 print:m-0 print:p-0 ${isSurveyPage ? "py-3" : "py-6"} lg:px-6 lg:py-6`}>
          <div className="w-full">
            {gpsStatus === "prompt" && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 print:hidden">
                <div className="flex items-center gap-2 font-medium">
                  <MapPin size={15} className="shrink-0 text-amber-700" />
                  <span>Live Location is required for attendance, nearby visits, and field reporting.</span>
                </div>
                <Button size="sm" onClick={() => void requestLiveGps()}>
                  Enable Live Location
                </Button>
              </div>
            )}
            <CampaignOverlay enabled={Boolean(user)} />
            {routeAllowed ? (
              children
            ) : (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
                <div className="font-bold">Access Restricted</div>
                <p className="mt-1">This module is either not enabled in your company subscription or not permitted for your role.</p>
              </div>
            )}
          </div>
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden print:hidden dark:border-line dark:bg-surface/95">
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = path === tab.href;
          return (
            <Link key={tab.href} href={tab.href} className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${active ? "text-brand-700 dark:text-brand-300" : "text-slate-500 dark:text-ink-muted"}`}>
              <Icon size={19} />
              {tab.label}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMobileMoreOpen(true)} className="flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-slate-500 dark:text-ink-muted">
          <MoreHorizontal size={19} />
          More
        </button>
      </nav>
      <MobileMoreSheet open={mobileMoreOpen} onClose={() => setMobileMoreOpen(false)} items={visibleNav} />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}
