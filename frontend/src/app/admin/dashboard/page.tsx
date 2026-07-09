"use client";

import { useQuery } from "@tanstack/react-query";
import { ClipboardCheck, FileText, HeartPulse, MapPinned, Store, UserPlus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/dashboard/StatCard";
import { ProductProgressChart } from "@/components/dashboard/ProductProgressChart";
import { TeamPerformanceChart } from "@/components/dashboard/TeamPerformanceChart";
import { CompetitorPriceChart } from "@/components/dashboard/CompetitorPriceChart";
import { api } from "@/lib/api";
import type { ChartPoint, DashboardSummary } from "@/types/dashboard";

function ChartShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <Card className="p-5"><div className="mb-4"><h2 className="section-title">{title}</h2><p className="muted-copy">{subtitle}</p></div>{children}</Card>;
}

export default function DashboardPage() {
  const summary = useQuery({ queryKey: ["summary"], queryFn: () => api<DashboardSummary>("/dashboard/summary") });
  const product = useQuery({ queryKey: ["product-progress"], queryFn: () => api<ChartPoint[]>("/dashboard/product-progress") });
  const team = useQuery({ queryKey: ["team-performance"], queryFn: () => api<ChartPoint[]>("/dashboard/team-performance") });
  const competitor = useQuery({ queryKey: ["competitor-price"], queryFn: () => api<ChartPoint[]>("/dashboard/competitor-price-comparison") });
  const s = summary.data;
  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><HeartPulse size={14} /> Business command center</div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Field Force Performance</h2>
          <p className="muted-copy">Monitor RCPA activity, approvals, product momentum and competitor price intelligence.</p>
        </div>
        <div className="rounded-2xl border border-white/70 bg-white/80 px-4 py-3 text-sm font-bold text-slate-600 shadow-sm">Live data from survey, master and approval APIs</div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <StatCard label="Today's Visits" value={s?.total_entries ?? 0} helper="All captured RCPA entries" icon={MapPinned} />
        <StatCard label="Submitted Surveys" value={s?.submitted ?? 0} helper="Waiting in workflow" icon={FileText} />
        <StatCard label="Pending Approvals" value={s?.submitted ?? 0} helper="Manager action required" icon={ClipboardCheck} />
        <StatCard label="Retailers Covered" value={(s?.approved ?? 0) + (s?.submitted ?? 0)} helper="Linked master coverage" icon={Store} />
        <StatCard label="Doctors Added" value={s?.total_entries ?? 0} helper="Mapped from survey forms" icon={UserPlus} />
        <StatCard label="Approved" value={s?.approved ?? 0} helper={`${s?.rejected ?? 0} rejected, ${s?.draft ?? 0} drafts`} icon={ClipboardCheck} />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <ChartShell title="Product-wise Progress" subtitle="Completion trend by active product templates."><ProductProgressChart data={product.data ?? []} /></ChartShell>
        <ChartShell title="Team Performance" subtitle="Field staff submission volume and coverage."><TeamPerformanceChart data={team.data ?? []} /></ChartShell>
        <ChartShell title="Competitor Pricing Comparison" subtitle="MRP intelligence collected from the market."><CompetitorPriceChart data={competitor.data ?? []} /></ChartShell>
        <Card className="p-5"><h2 className="section-title">Coverage Focus</h2><p className="muted-copy">Retailer, doctor, area and manager performance panels are ready for later analytics expansion.</p><div className="mt-5 grid gap-3 sm:grid-cols-2"><div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-black uppercase text-slate-400">Doctor Coverage</p><p className="mt-2 text-2xl font-black text-brand-900">{s?.total_entries ?? 0}</p></div><div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-black uppercase text-slate-400">Area Coverage</p><p className="mt-2 text-2xl font-black text-brand-900">{product.data?.length ?? 0}</p></div></div></Card>
      </div>
    </AppShell>
  );
}
