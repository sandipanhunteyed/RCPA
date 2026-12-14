"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";

const WIDTH_CLASSES = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" } as const;

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), textarea, input:not([disabled]), select, [tabindex]:not([tabindex="-1"])';

/** Generic right-anchored slide-over shell (overlay + sticky header/footer). Named width
 * tokens replace the 4+ ad hoc `max-w-*` conventions hand-rolled across drawers in the app --
 * `md` is the historical default so existing callers get identical width with no prop change. */
export function SlideOverDrawer({
  open,
  title,
  description,
  onClose,
  footer,
  children,
  width = "md",
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
  width?: keyof typeof WIDTH_CLASSES;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;

    function onKeydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusables = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (!focusables?.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKeydown);
    const focusTimer = setTimeout(() => {
      const inputs = panelRef.current?.querySelectorAll<HTMLElement>("input:not([disabled]), select:not([disabled]), textarea:not([disabled])");
      if (inputs?.length) inputs[0].focus();
      else panelRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus();
    }, 30);
    return () => {
      window.removeEventListener("keydown", onKeydown);
      clearTimeout(focusTimer);
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm dark:bg-black/55"
          role="presentation"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`ml-auto flex h-full w-full ${WIDTH_CLASSES[width]} flex-col overflow-y-auto bg-white shadow-elevated dark:bg-surface-elevated`}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-100 bg-white/95 p-5 backdrop-blur dark:border-line dark:bg-surface-elevated/95">
              <div className="min-w-0">
                <h3 className="text-lg font-black text-brand-900 dark:text-brand-200">{title}</h3>
                {description && <p className="mt-1 text-sm text-slate-500 dark:text-ink-muted">{description}</p>}
              </div>
              <button type="button" onClick={onClose} className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 dark:border-line dark:text-ink-muted dark:hover:bg-surface-muted" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 space-y-4 p-5">{children}</div>
            {footer && <div className="sticky bottom-0 z-10 border-t border-slate-100 bg-white/95 p-5 backdrop-blur dark:border-line dark:bg-surface-elevated/95">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
