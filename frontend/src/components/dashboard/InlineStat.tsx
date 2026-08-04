import type { LucideIcon } from "lucide-react";

/** A borderless stat block for use inside a Card that already provides its own
 * chrome -- avoids stacking another bordered/shadowed StatCard inside a Card
 * ("boxes-in-boxes"), while keeping the same label/value/icon shape. */
export function InlineStat({ label, value, icon: Icon }: { label: string; value: number | string; icon: LucideIcon }) {
  return (
    <div className="flex items-center gap-3">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
        <Icon size={17} />
      </div>
      <div>
        <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">{label}</p>
        <p className="mt-0.5 text-xl font-black tracking-tight text-brand-900">{value}</p>
      </div>
    </div>
  );
}
