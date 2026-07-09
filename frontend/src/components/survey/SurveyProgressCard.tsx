import { CalendarDays, Target } from "lucide-react";
import { Card } from "@/components/ui/card";

export function SurveyProgressCard({ label, count, target }: { label: string; count: number; target: number }) {
  const pct = Math.min(100, Math.round((count / Math.max(target, 1)) * 100));
  return (
    <Card className="overflow-hidden rounded-xl border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-black text-brand-700"><CalendarDays size={12} /> Progress</div>
          <p className="mt-2 text-xs font-semibold text-slate-500">{label}</p>
          <p className="mt-0.5 text-xl font-black tracking-tight text-brand-900">{count}/{target}</p>
        </div>
        <div className="relative grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-800">
          <Target size={16} />
          <span className="absolute -bottom-2 rounded-full bg-white px-1.5 py-0.5 text-[10px] font-black shadow-sm">{pct}%</span>
        </div>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-brand-600 to-emerald-400 transition-all" style={{ width: `${pct}%` }} /></div>
    </Card>
  );
}
