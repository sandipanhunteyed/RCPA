"use client";

import { useState } from "react";
import { ChevronDown, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function ObservationRowShell({
  title,
  subtitle,
  dirty,
  saving,
  deleting,
  readOnly,
  onSave,
  onDelete,
  children,
  defaultExpanded = false,
}: {
  title: string;
  subtitle?: string;
  dirty: boolean;
  saving: boolean;
  deleting: boolean;
  readOnly: boolean;
  onSave: () => void;
  onDelete: () => void;
  children: React.ReactNode;
  /** New/incomplete rows should open expanded so the user isn't hunting for a collapsed row
   * they just added; existing, previously-saved rows default collapsed to a one-line summary. */
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded || dirty);

  return (
    <Card className="p-3 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-expanded={expanded}
        >
          <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
          <span className="min-w-0">
            <span className="block truncate font-black text-slate-800 dark:text-ink-primary">{title}</span>
            {subtitle && <span className="block truncate text-xs text-slate-500 dark:text-ink-muted">{subtitle}</span>}
          </span>
        </button>
        {!readOnly && (
          <div className="flex shrink-0 items-center gap-2">
            {saving && <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-400"><Loader2 className="animate-spin" size={13} /> Saving</span>}
            {!saving && dirty && (
              <Button type="button" variant="secondary" className="h-8 px-2.5 text-xs" onClick={onSave}>
                Save
              </Button>
            )}
            {!saving && !dirty && <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">Saved</span>}
            <Button type="button" variant="ghost" className="h-8 px-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40" onClick={onDelete} disabled={deleting} aria-label="Remove row">
              {deleting ? <Loader2 className="animate-spin" size={15} /> : <Trash2 size={15} />}
            </Button>
          </div>
        )}
      </div>
      {expanded && <div className="mt-3 grid gap-3 sm:grid-cols-2">{children}</div>}
    </Card>
  );
}
