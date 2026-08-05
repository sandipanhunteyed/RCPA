"use client";

import { useState } from "react";
import { Filter, Search, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

/** Consistent filter row: an always-visible search box plus a collapsible section for
 * secondary filters (select dropdowns, date ranges, etc.) so filter-heavy pages don't each
 * invent their own collapse behavior below the `md` breakpoint. */
export function FilterBar({
  search,
  onSearchChange,
  searchPlaceholder = "Search...",
  children,
  onClear,
}: {
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  children?: React.ReactNode;
  onClear?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Card className="mb-4 p-3">
      <div className="flex flex-wrap items-center gap-2">
        {onSearchChange && (
          <label className="relative min-w-[200px] flex-1 normal-case tracking-normal">
            <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
            <input className="pl-9" placeholder={searchPlaceholder} value={search ?? ""} onChange={(event) => onSearchChange(event.target.value)} />
          </label>
        )}
        {children && (
          <Button variant="secondary" className="md:hidden" onClick={() => setExpanded((current) => !current)}>
            <Filter size={15} /> Filters
          </Button>
        )}
        {onClear && (
          <Button variant="ghost" onClick={onClear}>
            <X size={15} /> Clear
          </Button>
        )}
      </div>
      {children && <div className={`mt-3 flex-wrap items-center gap-2 md:flex ${expanded ? "flex" : "hidden"}`}>{children}</div>}
    </Card>
  );
}
