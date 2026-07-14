"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, FileBarChart2, FileSpreadsheet, Layers3 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { ReportCatalogItem } from "@/types/report";

function iconFor(category: string) {
  if (category.includes("Survey")) return FileBarChart2;
  if (category.includes("User")) return BarChart3;
  return Layers3;
}

export default function ReportsPage() {
  const catalog = useQuery({ queryKey: ["reports-catalog"], queryFn: () => api<ReportCatalogItem[]>("/reports/catalog") });
  const grouped = (catalog.data ?? []).reduce<Record<string, ReportCatalogItem[]>>((acc, item) => {
    acc[item.category] = [...(acc[item.category] ?? []), item];
    return acc;
  }, {});

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><BarChart3 size={14} /> Reports center</div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Reports & Analytics</h2>
          <p className="muted-copy">Open live business reports for surveys, products, territories, doctors, retailers and team productivity.</p>
        </div>
        <div className="rounded-2xl border border-white/70 bg-white/80 px-4 py-3 text-sm font-bold text-slate-600 shadow-sm">{catalog.data?.length ?? 0} live reports available</div>
      </div>

      {catalog.isLoading ? <Card className="p-6 text-sm text-slate-500">Loading report catalog...</Card> : null}
      {catalog.isError ? <Card className="p-6 text-sm text-rose-600">Unable to load the reports catalog right now.</Card> : null}

      <div className="space-y-6">
        {Object.entries(grouped).map(([category, items]) => {
          const Icon = iconFor(category);
          return (
            <section key={category}>
              <div className="mb-3 flex items-center gap-2">
                <div className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon size={18} /></div>
                <div>
                  <h3 className="text-lg font-black text-brand-900">{category}</h3>
                  <p className="text-sm text-slate-500">{items.length} working reports in this category.</p>
                </div>
              </div>
              <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
                {items.map((item) => (
                  <Link key={item.key} href={`/reports/${item.key}`}>
                    <Card className="h-full p-5 transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-base font-black text-brand-900">{item.title}</p>
                          <p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p>
                        </div>
                        <div className="grid size-10 place-items-center rounded-xl bg-slate-50 text-slate-600"><FileBarChart2 size={18} /></div>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {item.supported_exports.map((format) => <span key={format} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600"><FileSpreadsheet size={12} /> {format.toUpperCase()}</span>)}
                        {item.available_filters.slice(0, 3).map((filter) => <span key={filter} className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-700">{filter.replaceAll("_", " ")}</span>)}
                      </div>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </AppShell>
  );
}
