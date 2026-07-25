"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { readinessIcon, type ReadinessItem, type ReadinessStatus } from "@/lib/systemReadiness";

const STATUS_TEXT: Record<ReadinessStatus, string> = {
  ready: "text-emerald-700",
  warning: "text-amber-700",
  missing: "text-rose-700",
  not_configured: "text-rose-700",
};

/** Shared rendering for a readiness item -- used by the System Readiness page, the Setup
 * Wizard, and the Retailer Visits dashboard's configuration-warnings banner, so the same
 * ✔ / ⚠ / ❌ language and "Configure" links appear everywhere instead of three different UIs. */
export function ReadinessChecklist({ items, showConfigureLink = true }: { items: ReadinessItem[]; showConfigureLink?: boolean }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-center gap-2">
            <span className={`text-lg ${STATUS_TEXT[item.status]}`} aria-hidden="true">
              {readinessIcon(item.status)}
            </span>
            <div>
              <p className="font-bold text-slate-800">{item.label}</p>
              <p className={`text-xs ${STATUS_TEXT[item.status]}`}>{item.detail}</p>
            </div>
          </div>
          {showConfigureLink && item.status !== "ready" && (
            <Link href={item.configureHref}>
              <Button type="button" variant="secondary">
                {item.configureLabel}
              </Button>
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
