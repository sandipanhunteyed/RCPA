"use client";

import { Loader2, Trash2 } from "lucide-react";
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
}) {
  return (
    <Card className="p-3 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-black text-slate-800">{title}</p>
          {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
        </div>
        {!readOnly && (
          <div className="flex shrink-0 items-center gap-2">
            {saving && <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-400"><Loader2 className="animate-spin" size={13} /> Saving</span>}
            {!saving && dirty && (
              <Button type="button" variant="secondary" className="h-8 px-2.5 text-xs" onClick={onSave}>
                Save
              </Button>
            )}
            {!saving && !dirty && <span className="text-xs font-bold text-emerald-600">Saved</span>}
            <Button type="button" variant="ghost" className="h-8 px-2 text-rose-600 hover:bg-rose-50" onClick={onDelete} disabled={deleting} aria-label="Remove row">
              {deleting ? <Loader2 className="animate-spin" size={15} /> : <Trash2 size={15} />}
            </Button>
          </div>
        )}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">{children}</div>
    </Card>
  );
}
