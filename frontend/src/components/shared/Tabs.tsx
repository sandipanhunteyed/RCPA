"use client";

import { useId } from "react";
import { motion } from "framer-motion";

export type TabItem = { key: string; label: string; badge?: string | number };

/** Single shared segmented-tab control -- replaces the two independent hand-rolled tab strips
 * (Masters master-switcher, Users & Employees) and the unused `TabBar.tsx` it superseded. */
export function Tabs({ items, activeKey, onChange, className = "" }: { items: TabItem[]; activeKey: string; onChange: (key: string) => void; className?: string }) {
  const groupId = useId();
  return (
    <div role="tablist" className={`flex flex-wrap gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-surface-muted ${className}`}>
      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`${groupId}-${item.key}`}
            aria-selected={active}
            onClick={() => onChange(item.key)}
            className={`relative min-w-max rounded-lg px-3.5 py-2 text-sm font-black transition-colors ${active ? "text-white" : "text-slate-600 hover:text-slate-900 dark:text-ink-secondary dark:hover:text-ink-primary"}`}
          >
            {active && (
              <motion.div
                layoutId={`${groupId}-active-tab`}
                className="absolute inset-0 rounded-lg bg-brand-600"
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {item.label}
              {item.badge !== undefined && (
                <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-black ${active ? "bg-white/20" : "bg-white dark:bg-surface"}`}>{item.badge}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
