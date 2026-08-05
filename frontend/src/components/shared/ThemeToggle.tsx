"use client";

import { Laptop2, Moon, Sun } from "lucide-react";
import { useTheme, type ThemePreference } from "@/lib/theme";

const OPTIONS: { value: ThemePreference; icon: typeof Sun; label: string }[] = [
  { value: "light", icon: Sun, label: "Light" },
  { value: "dark", icon: Moon, label: "Dark" },
  { value: "system", icon: Laptop2, label: "System" },
];

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();

  if (compact) {
    const currentIndex = OPTIONS.findIndex((option) => option.value === theme);
    const current = OPTIONS[currentIndex === -1 ? 2 : currentIndex];
    const Icon = current.icon;
    return (
      <button
        type="button"
        onClick={() => setTheme(OPTIONS[(Math.max(currentIndex, 0) + 1) % OPTIONS.length].value)}
        className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-brand-200 hover:text-brand-700 dark:border-line dark:bg-surface dark:text-ink-secondary"
        title={`Theme: ${current.label} (click to cycle)`}
        aria-label={`Theme: ${current.label}. Click to change.`}
      >
        <Icon size={15} />
      </button>
    );
  }

  return (
    <div role="group" aria-label="Theme" className="inline-flex w-full rounded-lg border border-slate-200 p-0.5 dark:border-line">
      {OPTIONS.map(({ value, icon: Icon, label }) => (
        <button
          key={value}
          type="button"
          onClick={() => setTheme(value)}
          aria-pressed={theme === value}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-bold transition-colors ${
            theme === value ? "bg-brand-600 text-white" : "text-slate-500 hover:bg-slate-100 dark:text-ink-muted dark:hover:bg-surface-muted"
          }`}
        >
          <Icon size={13} /> {label}
        </button>
      ))}
    </div>
  );
}
