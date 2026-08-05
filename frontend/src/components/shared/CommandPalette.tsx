"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { CornerDownLeft, Package, Search, ShoppingCart, Stethoscope, Store, Users } from "lucide-react";
import { api, pageUrl, type Page } from "@/lib/api";
import { hasPermission } from "@/lib/permissions";
import type { UserMe } from "@/types/auth";
import type { MasterRecord } from "@/types/master";
import type { OrderListItem } from "@/types/order";
import type { EmployeeRecord } from "@/types/workforce";
import { NAV_PAGES, type NavPage } from "@/components/layout/navConfig";

type PaletteResult = {
  key: string;
  label: string;
  description?: string;
  href: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
};

function useDebouncedValue(value: string, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function CommandPalette({ user }: { user?: UserMe }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const debouncedQuery = useDebouncedValue(query, 300);
  const canSearchOrders = hasPermission(user, "orders.view");
  const canSearchEmployees = ["admin", "super_admin", "manager"].includes(user?.role ?? "");

  useEffect(() => {
    function onKeydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeydown);
    return () => window.removeEventListener("keydown", onKeydown);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      const timer = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [open]);

  const pageResults = useMemo<PaletteResult[]>(() => {
    const term = query.trim().toLowerCase();
    return NAV_PAGES.filter((page: NavPage) => (!page.permission || hasPermission(user, page.permission)))
      .filter((page) => !term || page.label.toLowerCase().includes(term) || page.group.toLowerCase().includes(term))
      .slice(0, 8)
      .map((page) => ({ key: `page-${page.href}`, label: page.label, description: page.group, href: page.href, icon: Search }));
  }, [query, user]);

  const liveEnabled = open && debouncedQuery.trim().length >= 2;
  const retailers = useQuery({
    queryKey: ["command-palette", "retailers", debouncedQuery],
    queryFn: () => api<Page<MasterRecord>>(pageUrl("/retailers", { search: debouncedQuery, size: 5 })),
    enabled: liveEnabled,
  });
  const doctors = useQuery({
    queryKey: ["command-palette", "doctors", debouncedQuery],
    queryFn: () => api<Page<MasterRecord>>(pageUrl("/doctors", { search: debouncedQuery, size: 5 })),
    enabled: liveEnabled,
  });
  const products = useQuery({
    queryKey: ["command-palette", "products", debouncedQuery],
    queryFn: () => api<Page<MasterRecord>>(pageUrl("/products", { search: debouncedQuery, size: 5 })),
    enabled: liveEnabled,
  });
  const orders = useQuery({
    queryKey: ["command-palette", "orders", debouncedQuery],
    queryFn: () => api<Page<OrderListItem>>(pageUrl("/orders", { search: debouncedQuery, size: 5 })),
    enabled: liveEnabled && canSearchOrders,
  });
  const employees = useQuery({
    queryKey: ["command-palette", "employees", debouncedQuery],
    queryFn: () => api<Page<EmployeeRecord>>(pageUrl("/employees", { search: debouncedQuery, size: 5 })),
    enabled: liveEnabled && canSearchEmployees,
  });

  const liveResults = useMemo<PaletteResult[]>(() => {
    if (!liveEnabled) return [];
    const results: PaletteResult[] = [];
    (retailers.data?.items ?? []).forEach((item) => results.push({ key: `retailer-${item.id}`, label: item.name, description: "Retailer", href: `/admin/masters?master=retailers&highlight=${item.id}`, icon: Store }));
    (doctors.data?.items ?? []).forEach((item) => results.push({ key: `doctor-${item.id}`, label: item.name, description: "Doctor", href: `/admin/masters?master=doctors&highlight=${item.id}`, icon: Stethoscope }));
    (products.data?.items ?? []).forEach((item) => results.push({ key: `product-${item.id}`, label: item.name, description: "Product", href: `/admin/masters?master=products&highlight=${item.id}`, icon: Package }));
    (orders.data?.items ?? []).forEach((item) => results.push({ key: `order-${item.id}`, label: item.order_reference, description: item.retailer_name ? `Order - ${item.retailer_name}` : "Order", href: `/orders/${item.id}`, icon: ShoppingCart }));
    (employees.data?.items ?? []).forEach((item) => results.push({ key: `employee-${item.id}`, label: item.name, description: item.role_name ? `Employee - ${item.role_name}` : "Employee", href: `/admin/users?tab=users&highlight=${item.id}`, icon: Users }));
    return results;
  }, [liveEnabled, retailers.data, doctors.data, products.data, orders.data, employees.data]);

  const allResults = useMemo(() => [...pageResults, ...liveResults], [pageResults, liveResults]);
  const isSearching = liveEnabled && (retailers.isFetching || doctors.isFetching || products.isFetching || orders.isFetching || employees.isFetching);

  useEffect(() => {
    setActiveIndex(0);
  }, [allResults.length]);

  function navigate(href: string) {
    setOpen(false);
    router.push(href);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => Math.min(current + 1, allResults.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = allResults[activeIndex];
      if (target) navigate(target.href);
    }
  }

  return (
    <>
      <CommandPaletteTrigger onOpen={() => setOpen(true)} />
      <AnimatePresence>
        {open && (
          <motion.div
          className="fixed inset-0 z-[60] grid place-items-start justify-center bg-slate-950/40 px-4 pt-[12vh] dark:bg-black/60"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={() => setOpen(false)}
          role="presentation"
        >
          <motion.div
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-elevated dark:border-line dark:bg-surface-elevated"
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
          >
            <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3 dark:border-line">
              <Search size={18} className="text-slate-400" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Search pages, retailers, doctors, products, orders, employees..."
                className="h-9 flex-1 border-0 bg-transparent p-0 text-sm shadow-none outline-none ring-0 focus:ring-0"
                aria-label="Search"
              />
              <kbd className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-slate-400 dark:border-line dark:bg-surface-muted">Esc</kbd>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-2">
              {isSearching && <div className="px-3 py-2 text-xs font-semibold text-slate-400">Searching...</div>}
              {!allResults.length && !isSearching && (
                <div className="px-3 py-8 text-center text-sm text-slate-500">
                  {query.trim().length >= 2 ? "No matches found." : "Type to search pages, retailers, doctors, products, orders, or employees."}
                </div>
              )}
              {allResults.map((result, index) => {
                const Icon = result.icon;
                const active = index === activeIndex;
                return (
                  <button
                    key={result.key}
                    type="button"
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => navigate(result.href)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${active ? "bg-brand-50 text-brand-900 dark:bg-brand-950/60" : "text-slate-700 dark:text-ink-secondary"}`}
                  >
                    <Icon size={16} className="shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1 truncate font-bold">{result.label}</span>
                    {result.description && <span className="shrink-0 truncate text-xs font-semibold text-slate-400">{result.description}</span>}
                    {active && <CornerDownLeft size={14} className="shrink-0 text-brand-500" />}
                  </button>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function CommandPaletteTrigger({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="hidden w-full max-w-[220px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-sm text-slate-400 shadow-sm transition hover:border-brand-200 xl:flex dark:border-line dark:bg-surface"
    >
      <Search size={15} />
      <span className="flex-1">Search...</span>
      <kbd className="rounded border border-slate-200 bg-slate-50 px-1 text-[10px] font-bold text-slate-400 dark:border-line dark:bg-surface-muted">Ctrl K</kbd>
    </button>
  );
}
