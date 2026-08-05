"use client";

import { useEffect, useState } from "react";
import { clsx } from "clsx";

type Toast = { id: number; title: string; description?: string; tone?: "success" | "error" | "info" };

export function toast(input: Omit<Toast, "id"> | string) {
  const detail = typeof input === "string" ? { title: input } : input;
  window.dispatchEvent(new CustomEvent("rcpa-toast", { detail }));
}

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
      {items.map((item) => (
        <div key={item.id} className={clsx("rounded-lg border bg-white p-4 shadow-soft dark:bg-surface-elevated dark:shadow-none", item.tone === "error" ? "border-rose-200" : item.tone === "success" ? "border-emerald-200" : "border-slate-200")}>
          <p className="font-semibold text-brand-900">{item.title}</p>
          {item.description && <p className="mt-1 text-sm text-slate-500">{item.description}</p>}
        </div>
      ))}
    </div>
  );
}