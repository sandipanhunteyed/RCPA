"use client";

import type { LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";

export type StatAccent = "indigo" | "amber" | "emerald" | "violet" | "rose" | "sky";

const ACCENTS: Record<
  StatAccent,
  {
    bar: string;
    corner: string;
    iconBox: string;
    value: string;
    hoverBorder: string;
  }
> = {
  indigo: {
    bar: "from-indigo-500 via-blue-500 to-sky-400",
    corner: "from-indigo-100/90 to-sky-50/70 dark:from-indigo-500/20 dark:to-sky-500/5",
    iconBox: "bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 group-hover:text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 dark:group-hover:bg-indigo-500/30",
    value: "text-slate-900",
    hoverBorder: "hover:border-indigo-200/80 dark:hover:border-indigo-400/50 hover:shadow-[0_12px_30px_-10px_rgba(79,70,229,0.22)]",
  },
  amber: {
    bar: "from-amber-500 via-orange-500 to-rose-400",
    corner: "from-amber-100/90 to-orange-50/70 dark:from-amber-500/20 dark:to-orange-500/5",
    iconBox: "bg-amber-50 text-amber-600 group-hover:bg-amber-100 group-hover:text-amber-700 dark:bg-amber-500/20 dark:text-amber-300 dark:group-hover:bg-amber-500/30",
    value: "text-slate-900",
    hoverBorder: "hover:border-amber-200/80 dark:hover:border-amber-400/50 hover:shadow-[0_12px_30px_-10px_rgba(245,158,11,0.22)]",
  },
  emerald: {
    bar: "from-emerald-500 via-teal-500 to-cyan-400",
    corner: "from-emerald-100/90 to-teal-50/70 dark:from-emerald-500/20 dark:to-teal-500/5",
    iconBox: "bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100 group-hover:text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 dark:group-hover:bg-emerald-500/30",
    value: "text-slate-900",
    hoverBorder: "hover:border-emerald-200/80 dark:hover:border-emerald-400/50 hover:shadow-[0_12px_30px_-10px_rgba(16,185,129,0.22)]",
  },
  violet: {
    bar: "from-violet-500 via-purple-500 to-fuchsia-400",
    corner: "from-violet-100/90 to-purple-50/70 dark:from-violet-500/20 dark:to-purple-500/5",
    iconBox: "bg-violet-50 text-violet-600 group-hover:bg-violet-100 group-hover:text-violet-700 dark:bg-violet-500/20 dark:text-violet-300 dark:group-hover:bg-violet-500/30",
    value: "text-slate-900",
    hoverBorder: "hover:border-violet-200/80 dark:hover:border-violet-400/50 hover:shadow-[0_12px_30px_-10px_rgba(139,92,246,0.22)]",
  },
  rose: {
    bar: "from-rose-500 via-pink-500 to-orange-400",
    corner: "from-rose-100/90 to-pink-50/70 dark:from-rose-500/20 dark:to-pink-500/5",
    iconBox: "bg-rose-50 text-rose-600 group-hover:bg-rose-100 group-hover:text-rose-700 dark:bg-rose-500/20 dark:text-rose-300 dark:group-hover:bg-rose-500/30",
    value: "text-slate-900",
    hoverBorder: "hover:border-rose-200/80 dark:hover:border-rose-400/50 hover:shadow-[0_12px_30px_-10px_rgba(244,63,94,0.22)]",
  },
  sky: {
    bar: "from-sky-500 via-cyan-500 to-teal-400",
    corner: "from-sky-100/90 to-cyan-50/70 dark:from-sky-500/20 dark:to-cyan-500/5",
    iconBox: "bg-sky-50 text-sky-600 group-hover:bg-sky-100 group-hover:text-sky-700 dark:bg-sky-500/20 dark:text-sky-300 dark:group-hover:bg-sky-500/30",
    value: "text-slate-900",
    hoverBorder: "hover:border-sky-200/80 dark:hover:border-sky-400/50 hover:shadow-[0_12px_30px_-10px_rgba(14,165,233,0.22)]",
  },
};

export function StatCard({
  label,
  value,
  helper,
  icon: Icon = TrendingUp,
  accent = "indigo",
  delay = 0,
}: {
  label: string;
  value: number | string;
  helper?: string;
  icon?: LucideIcon;
  accent?: StatAccent;
  delay?: number;
}) {
  const palette = ACCENTS[accent];
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -4 }}
    >
      <Card className={`group relative overflow-hidden p-5 transition-all duration-300 ease-out ${palette.hoverBorder}`}>
        <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${palette.bar}`} />
        <div className={`absolute right-0 top-0 size-24 rounded-bl-full bg-gradient-to-br ${palette.corner} opacity-80 transition-transform duration-300 ease-out group-hover:scale-110`} />
        <div className="relative flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-slate-400">{label}</p>
            <p className={`mt-2 text-3xl font-black tracking-tight ${palette.value}`}>{value}</p>
            {helper && <p className="mt-2 text-xs font-semibold text-slate-500">{helper}</p>}
          </div>
          <div className={`grid size-11 shrink-0 place-items-center rounded-2xl transition-all duration-300 ease-out group-hover:scale-110 group-hover:rotate-3 ${palette.iconBox}`}>
            <Icon size={20} />
          </div>
        </div>
      </Card>
    </motion.div>
  );
}
