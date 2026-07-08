"use client";

import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/dashboard/StatCard";
import { ProductProgressChart } from "@/components/dashboard/ProductProgressChart";
import { TeamPerformanceChart } from "@/components/dashboard/TeamPerformanceChart";
import { CompetitorPriceChart } from "@/components/dashboard/CompetitorPriceChart";
import { api } from "@/lib/api";
import type { ChartPoint, DashboardSummary } from "@/types/dashboard";

export default function DashboardPage() {
  const summary = useQuery({ queryKey: ["summary"], queryFn: () => api<DashboardSummary>("/dashboard/summary") });
  const product = useQuery({ queryKey: ["product-progress"], queryFn: () => api<ChartPoint[]>("/dashboard/product-progress") });
  const team = useQuery({ queryKey: ["team-performance"], queryFn: () => api<ChartPoint[]>("/dashboard/team-performance") });
  const competitor = useQuery({ queryKey: ["competitor-price"], queryFn: () => api<ChartPoint[]>("/dashboard/competitor-price-comparison") });
  const s = summary.data;
  return (
    <AppShell>
      <div className="grid gap-3 md:grid-cols-5">
        <StatCard label="Total Entries" value={s?.total_entries ?? 0} /><StatCard label="Submitted" value={s?.submitted ?? 0} /><StatCard label="Approved" value={s?.approved ?? 0} /><StatCard label="Rejected" value={s?.rejected ?? 0} /><StatCard label="Draft" value={s?.draft ?? 0} />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card className="p-4"><h2 className="mb-4 font-bold text-brand-900">Product Progress</h2><ProductProgressChart data={product.data ?? []} /></Card>
        <Card className="p-4"><h2 className="mb-4 font-bold text-brand-900">Team Performance</h2><TeamPerformanceChart data={team.data ?? []} /></Card>
        <Card className="p-4 lg:col-span-2"><h2 className="mb-4 font-bold text-brand-900">Competitor Price Comparison</h2><CompetitorPriceChart data={competitor.data ?? []} /></Card>
      </div>
    </AppShell>
  );
}
