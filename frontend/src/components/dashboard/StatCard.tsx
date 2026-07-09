import type { LucideIcon } from "lucide-react";
import { TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";

export function StatCard({ label, value, helper, icon: Icon = TrendingUp }: { label: string; value: number | string; helper?: string; icon?: LucideIcon }) {
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="absolute right-0 top-0 size-20 rounded-bl-full bg-brand-50" />
      <div className="relative flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-slate-400">{label}</p>
          <p className="mt-2 text-3xl font-black tracking-tight text-brand-900">{value}</p>
          {helper && <p className="mt-2 text-xs font-semibold text-slate-500">{helper}</p>}
        </div>
        <div className="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Icon size={20} /></div>
      </div>
    </Card>
  );
}
