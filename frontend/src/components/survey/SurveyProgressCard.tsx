import { Card } from "@/components/ui/card";

export function SurveyProgressCard({ label, count, target }: { label: string; count: number; target: number }) {
  const pct = Math.min(100, Math.round((count / Math.max(target, 1)) * 100));
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-500">{label}</p>
          <p className="text-2xl font-bold text-brand-900">{count}/{target}</p>
        </div>
        <div className="grid size-14 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{pct}%</div>
      </div>
      <div className="mt-3 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} /></div>
    </Card>
  );
}
