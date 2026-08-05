"use client";

import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";

/** Standard "nothing here" panel: what's missing, why it matters, and what fixes it -- the
 * three things the spec asks every empty state to explain, instead of a bare "No data" line. */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-14 text-center dark:border-line dark:bg-surface-muted/40">
      <div className="grid size-12 place-items-center rounded-full bg-white text-slate-400 shadow-sm dark:bg-surface dark:text-ink-muted">
        <Icon size={22} />
      </div>
      <div>
        <p className="text-sm font-black text-slate-700 dark:text-ink-primary">{title}</p>
        {description && <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-ink-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
