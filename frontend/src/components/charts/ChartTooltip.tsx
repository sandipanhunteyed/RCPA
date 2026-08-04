type TooltipPayloadEntry = {
  value?: number | string;
  color?: string;
  name?: string;
};

export function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipPayloadEntry[]; label?: string }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-slate-900/90 p-3 text-white shadow-xl backdrop-blur-md">
      <p className="text-xs font-bold uppercase tracking-wide text-slate-300">{label}</p>
      <div className="mt-1 space-y-0.5">
        {payload.map((entry, index) => (
          <p key={index} className="flex items-center gap-2 text-sm font-black">
            <span className="size-2 rounded-full" style={{ backgroundColor: entry.color }} />
            {entry.value}
          </p>
        ))}
      </div>
    </div>
  );
}
