"use client";

import Link from "next/link";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Reused everywhere a master-data dropdown or list could be empty (Doctors, Competitors,
 * Retailers, Beats, Practice Locations, Active Products, ...). Never show a bare empty
 * dropdown -- always explain why it's empty, and give a direct way to fix it. */
export function EmptyStateNotice({
  reason,
  fix,
  actionLabel,
  actionHref,
}: {
  reason: string;
  fix: string;
  actionLabel?: string;
  actionHref?: string;
}) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
      <Info size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
      <div className="space-y-1">
        <p>{reason}</p>
        <p className="text-xs text-slate-500">{fix}</p>
        {actionLabel && actionHref && (
          <Link href={actionHref}>
            <Button type="button" variant="secondary" className="mt-1">
              {actionLabel}
            </Button>
          </Link>
        )}
      </div>
    </div>
  );
}
