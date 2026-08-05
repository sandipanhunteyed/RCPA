"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, CircleAlert, Info } from "lucide-react";

type Toast = { id: number; title: string; description?: string; tone?: "success" | "error" | "info" };

export function toast(input: Omit<Toast, "id"> | string) {
  const detail = typeof input === "string" ? { title: input } : input;
  window.dispatchEvent(new CustomEvent("rcpa-toast", { detail }));
}

const TONE_STYLES = {
  success: { border: "border-emerald-200 dark:border-emerald-900/50", icon: <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400" />, iconBg: "bg-emerald-50 dark:bg-emerald-950/60" },
  error: { border: "border-rose-200 dark:border-rose-900/50", icon: <CircleAlert size={18} className="text-rose-600 dark:text-rose-400" />, iconBg: "bg-rose-50 dark:bg-rose-950/60" },
  info: { border: "border-slate-200 dark:border-line", icon: <Info size={18} className="text-sky-600 dark:text-sky-400" />, iconBg: "bg-sky-50 dark:bg-sky-950/60" },
} as const;

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);

  useEffect(() => {
    function onToast(event: Event) {
      const detail = (event as CustomEvent<Omit<Toast, "id">>).detail;
      const item = { ...detail, id: Date.now() };
      setItems((current) => [...current, item]);
      setTimeout(() => setItems((current) => current.filter((toastItem) => toastItem.id !== item.id)), 3500);
    }
    window.addEventListener("rcpa-toast", onToast);
    return () => window.removeEventListener("rcpa-toast", onToast);
  }, []);

  return (
    <div className="fixed right-4 top-4 z-50 grid w-[calc(100%-2rem)] max-w-sm gap-2">
      <AnimatePresence initial={false}>
        {items.map((item) => {
          const tone = TONE_STYLES[item.tone ?? "info"];
          return (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, transition: { duration: 0.15 } }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className={`flex items-start gap-3 rounded-lg border bg-white p-4 shadow-soft dark:bg-surface-elevated dark:shadow-none ${tone.border}`}
            >
              <div className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full ${tone.iconBg}`}>{tone.icon}</div>
              <div className="min-w-0">
                <p className="font-semibold text-brand-900 dark:text-brand-200">{item.title}</p>
                {item.description && <p className="mt-1 text-sm text-slate-500 dark:text-ink-muted">{item.description}</p>}
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
