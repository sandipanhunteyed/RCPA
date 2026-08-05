"use client";

import { Card } from "@/components/ui/card";

export type SummaryCardItem = {
  key: string;
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "default" | "success" | "warning" | "danger";
};

const TONE_VALUE_CLASSES: Record<NonNullable<SummaryCardItem["tone"]>, string> = {
  default: "text-brand-900 dark:text-brand-200",
  success: "text-emerald-700 dark:text-emerald-300",
  warning: "text-amber-700 dark:text-amber-300",
  danger: "text-rose-700 dark:text-rose-300",
};

// Tailwind needs literal class names in source to keep them in the JIT-scanned build --
// a computed `md:grid-cols-${n}` string would be silently dropped, so this maps to a fixed set.
const COLUMN_CLASSES: Record<number, string> = {
  1: "md:grid-cols-1",
  2: "md:grid-cols-2",
  3: "md:grid-cols-3",
  4: "md:grid-cols-4",
  5: "md:grid-cols-5",
  6: "md:grid-cols-6",
};

export function SummaryCards({ items }: { items: SummaryCardItem[] }) {
  if (!items.length) return null;
  const columns = COLUMN_CLASSES[Math.min(items.length, 6)] ?? COLUMN_CLASSES[4];
  return (
    <div className={`mb-5 grid grid-cols-2 gap-3 ${columns}`}>
      {items.map((item) => (
        <Card key={item.key} className="p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-400">{item.label}</p>
          <p className={`mt-1 text-2xl font-black ${TONE_VALUE_CLASSES[item.tone ?? "default"]}`}>{item.value}</p>
          {item.hint && <p className="mt-1 text-xs font-semibold text-slate-400">{item.hint}</p>}
        </Card>
      ))}
    </div>
  );
}
