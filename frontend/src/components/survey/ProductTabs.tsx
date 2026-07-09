"use client";

import { Activity, CheckCircle2 } from "lucide-react";
import type { Product } from "@/types/master";

export function ProductTabs({ products, activeId, counts, onChange }: { products: Product[]; activeId?: string; counts: Record<string, string>; onChange: (id: string) => void }) {
  return (
    <div className="sticky top-[132px] z-10 -mx-4 mb-5 overflow-x-auto border-y border-white/70 bg-white/80 px-4 py-3 backdrop-blur-xl lg:top-[74px] lg:-mx-7 lg:px-7">
      <div className="flex gap-3">
        {products.map((product, index) => {
          const [doneRaw, targetRaw] = (counts[product.id] ?? "0/40").split("/");
          const done = Number(doneRaw) || 0;
          const target = Number(targetRaw) || 40;
          const pct = Math.min(100, Math.round((done / Math.max(target, 1)) * 100));
          const active = activeId === product.id;
          return (
            <button key={product.id} onClick={() => onChange(product.id)} className={`min-w-[230px] rounded-2xl border p-4 text-left transition duration-200 ${active ? "border-brand-200 bg-brand-600 text-white shadow-soft" : "border-white bg-white/90 text-slate-700 hover:-translate-y-0.5 hover:border-brand-100 hover:shadow-soft"}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className={`text-xs font-black uppercase tracking-wide ${active ? "text-brand-50" : "text-slate-400"}`}>Product {index + 1}</p>
                  <p className="mt-1 font-black tracking-tight">{product.name}</p>
                </div>
                <div className={`grid size-9 place-items-center rounded-xl ${active ? "bg-white/20" : "bg-brand-50 text-brand-700"}`}>{pct >= 100 ? <CheckCircle2 size={18} /> : <Activity size={18} />}</div>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div>
                  <p className={`text-xs ${active ? "text-brand-50" : "text-slate-500"}`}>Today / target</p>
                  <p className="text-2xl font-black">{done}/{target}</p>
                </div>
                <p className="text-sm font-black">{pct}%</p>
              </div>
              <div className={`mt-3 h-2 overflow-hidden rounded-full ${active ? "bg-white/20" : "bg-slate-100"}`}><div className={`h-full rounded-full ${active ? "bg-white" : "bg-brand-500"}`} style={{ width: `${pct}%` }} /></div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
