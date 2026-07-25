"use client";

import { X } from "lucide-react";

/** Generic right-anchored slide-over shell (overlay + sticky header/footer), extracted from
 * the Survey Template Builder's FieldEditorDrawer layout skeleton so any builder can reuse the
 * same drawer chrome without depending on Survey-specific field logic. */
export function SlideOverDrawer({
  open,
  title,
  description,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title}>
      <aside className="ml-auto flex h-full w-full max-w-xl flex-col overflow-y-auto bg-white shadow-soft">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-100 bg-white/95 p-5 backdrop-blur">
          <div>
            <h3 className="text-lg font-black text-brand-900">{title}</h3>
            {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 space-y-4 p-5">{children}</div>
        {footer && <div className="sticky bottom-0 z-10 border-t border-slate-100 bg-white/95 p-5 backdrop-blur">{footer}</div>}
      </aside>
    </div>
  );
}
