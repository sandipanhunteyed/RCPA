import { CalendarDays, Target } from "lucide-react";
import { Card } from "@/components/ui/card";

export function SurveyProgressCard({ label, count, target }: { label: string; count: number; target: number }) {
  const pct = Math.min(100, Math.round((count / Math.max(target, 1)) * 100));
  return (
    <Card className="overflow-hidden p-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><CalendarDays size={14} /> Today</div>
          <p className="mt-3 text-sm font-semibold text-slate-500">{label}</p>
          <p className="mt-1 text-3xl font-black tracking-tight text-brand-900">{count}/{target}</p>
        </div>
        <div className="relative grid size-20 place-items-center rounded-3xl bg-brand-50 text-brand-800">
          <Target size={22} />
          <span className="absolute -bottom-2 rounded-full bg-white px-2 py-1 text-xs font-black shadow-sm">{pct}%</span>
        </div>
      </div>
      <div className="mt-5 h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-brand-600 to-emerald-400 transition-all" style={{ width: `${pct}%` }} /></div>
    </Card>
  );
}
