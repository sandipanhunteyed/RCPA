"use client";

import { Activity, CheckCircle2 } from "lucide-react";
import type { Product } from "@/types/master";

export function ProductTabs({ products, activeId, counts, onChange }: { products: Product[]; activeId?: string; counts: Record<string, string>; onChange: (id: string) => void }) {
  return (
    <div className="sticky top-[92px] z-10 -mx-4 mb-3 overflow-x-auto border-y border-slate-200 bg-white/92 px-4 py-2 backdrop-blur lg:top-[57px] lg:-mx-5 lg:px-5">
      <div className="flex gap-2">
        {products.map((product, index) => {
          const [doneRaw, targetRaw] = (counts[product.id] ?? "0/40").split("/");
          const done = Number(doneRaw) || 0;
          const target = Number(targetRaw) || 40;
          const pct = Math.min(100, Math.round((done / Math.max(target, 1)) * 100));
          const active = activeId === product.id;
          return (
            <button key={product.id} onClick={() => onChange(product.id)} className={`min-w-[180px] rounded-xl border px-3 py-2.5 text-left transition ${active ? "border-brand-200 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-brand-100 hover:bg-brand-50/60"}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className={`text-[10px] font-black uppercase tracking-wide ${active ? "text-brand-50" : "text-slate-400"}`}>Product {index + 1}</p>
                  <p className="truncate text-sm font-black tracking-tight">{product.name}</p>
                </div>
                <div className={`grid size-7 shrink-0 place-items-center rounded-lg ${active ? "bg-white/20" : "bg-brand-50 text-brand-700"}`}>{pct >= 100 ? <CheckCircle2 size={14} /> : <Activity size={14} />}</div>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs font-semibold">
                <span>{done}/{target}</span>
                <span>{pct}%</span>
              </div>
              <div className={`mt-2 h-1.5 overflow-hidden rounded-full ${active ? "bg-white/20" : "bg-slate-100"}`}><div className={`h-full rounded-full ${active ? "bg-white" : "bg-brand-500"}`} style={{ width: `${pct}%` }} /></div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
