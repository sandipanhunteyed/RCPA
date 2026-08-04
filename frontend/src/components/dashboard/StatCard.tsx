import type { LucideIcon } from "lucide-react";
import { TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";

export function StatCard({ label, value, helper, icon: Icon = TrendingUp }: { label: string; value: number | string; helper?: string; icon?: LucideIcon }) {
  return (
    <Card className="group relative overflow-hidden p-5 transition-all duration-300 ease-out hover:-translate-y-1 hover:border-brand-200/70 hover:shadow-glow">
      <div className="absolute right-0 top-0 size-24 rounded-bl-full bg-gradient-to-br from-brand-100 to-brand-50 opacity-80 transition-transform duration-300 ease-out group-hover:scale-110" />
      <div className="relative flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-black uppercase tracking-wider text-slate-400">{label}</p>
          <p className="mt-2 text-3xl font-black tracking-tight text-brand-900">{value}</p>
          {helper && <p className="mt-2 text-xs font-semibold text-slate-500">{helper}</p>}
        </div>
        <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700 transition-transform duration-300 ease-out group-hover:scale-110 group-hover:bg-brand-100">
          <Icon size={20} />
        </div>
      </div>
    </Card>
  );
}
