"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/button";

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), textarea, input:not([disabled]), select, [tabindex]:not([tabindex="-1"])';

export function ConfirmDialog({ open, title, description, confirmLabel = "Confirm", tone = "primary", onCancel, onConfirm }: { open: boolean; title: string; description?: string; confirmLabel?: string; tone?: "primary" | "danger"; onCancel: () => void; onConfirm: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;

    function onKeydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCancel();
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
    const focusTimer = setTimeout(() => panelRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus(), 30);
    return () => {
      window.removeEventListener("keydown", onKeydown);
      clearTimeout(focusTimer);
    };
  }, [open, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 dark:bg-black/60"
          role="presentation"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={onCancel}
        >
          <motion.div
            ref={panelRef}
            role="alertdialog"
            aria-modal="true"
            aria-label={title}
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 shadow-soft dark:border-line dark:bg-surface dark:shadow-none"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-brand-900 dark:text-brand-200">{title}</h2>
            {description && <p className="mt-2 text-sm text-slate-500 dark:text-ink-muted">{description}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" onClick={onCancel}>Cancel</Button>
              <Button variant={tone === "danger" ? "danger" : "primary"} onClick={onConfirm}>{confirmLabel}</Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
