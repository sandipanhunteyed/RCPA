"use client";

import type { Product } from "@/types/master";

export function ProductTabs({ products, activeId, counts, onChange }: { products: Product[]; activeId?: string; counts: Record<string, string>; onChange: (id: string) => void }) {
  return (
    <div className="sticky top-[118px] z-10 -mx-4 mb-4 overflow-x-auto border-y border-slate-200 bg-white px-4 py-3">
      <div className="flex gap-2">
        {products.map((product) => (
          <button key={product.id} onClick={() => onChange(product.id)} className={`min-w-max rounded-lg px-4 py-2 text-left text-sm font-bold ${activeId === product.id ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700"}`}>
            {product.name}
            <span className="ml-2 rounded-full bg-white/25 px-2 py-0.5 text-xs">{counts[product.id] ?? "0/40"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
