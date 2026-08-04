"use client";

import { useQuery } from "@tanstack/react-query";
import { Archive, FileText, HeartPulse, MapPinned, Store, UserPlus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/dashboard/StatCard";
import { ProductProgressChart } from "@/components/dashboard/ProductProgressChart";
import { TeamPerformanceChart } from "@/components/dashboard/TeamPerformanceChart";
import { CompetitorPriceChart } from "@/components/dashboard/CompetitorPriceChart";
import { VisitsDashboardSummary } from "@/components/retailer-visits/VisitsDashboardSummary";
import { AttendanceOverview } from "@/components/dashboard/AttendanceOverview";
import { OrdersOverview } from "@/components/dashboard/OrdersOverview";
import { OrderFulfilmentOverview } from "@/components/dashboard/OrderFulfilmentOverview";
import { api } from "@/lib/api";
import { me } from "@/lib/auth";
import type { ChartPoint, DashboardSummary } from "@/types/dashboard";

function ChartShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <Card className="p-5"><div className="mb-4"><h2 className="section-title">{title}</h2><p className="muted-copy">{subtitle}</p></div>{children}</Card>;
}

export default function DashboardPage() {
  const authUser = useQuery({ queryKey: ["me"], queryFn: me });
  const isAdmin = authUser.data?.role === "admin" || authUser.data?.role === "super_admin";
  const isManager = authUser.data?.role === "manager";

  const summary = useQuery({ queryKey: ["summary"], queryFn: () => api<DashboardSummary>("/dashboard/summary"), enabled: isAdmin });
  const product = useQuery({ queryKey: ["product-progress"], queryFn: () => api<ChartPoint[]>("/dashboard/product-progress"), enabled: isAdmin });
  const team = useQuery({ queryKey: ["team-performance"], queryFn: () => api<ChartPoint[]>("/dashboard/team-performance"), enabled: isAdmin || isManager });
  const competitor = useQuery({ queryKey: ["competitor-price"], queryFn: () => api<ChartPoint[]>("/dashboard/competitor-price-comparison"), enabled: isAdmin });
  const s = summary.data;
  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><HeartPulse size={14} /> Business command center</div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Dashboard</h2>
          <p className="muted-copy">
            {isAdmin ? "Configuration status, pending requests, today's visits and survey analytics." : isManager ? "Your team's performance, pending approvals and today's visits." : "Today's retailers, draft visits and your pending requests."}
          </p>
        </div>
        {isAdmin && <div className="rounded-2xl border border-white/70 bg-white/80 px-4 py-3 text-sm font-bold text-slate-600 shadow-sm">Live data from survey and master APIs</div>}
      </div>

      <div className="mb-6">
        <VisitsDashboardSummary user={authUser.data} />
      </div>

      <div className="mb-6 grid gap-5 xl:grid-cols-2">
        <AttendanceOverview user={authUser.data} />
        <OrdersOverview user={authUser.data} />
      </div>

      <div className="mb-6">
        <OrderFulfilmentOverview user={authUser.data} />
      </div>

      {isManager && !isAdmin && (
        <ChartShell title="Team Performance" subtitle="Field staff submission volume and coverage.">
          <TeamPerformanceChart data={team.data ?? []} />
        </ChartShell>
      )}

      {isAdmin && (
        <>
          <div className="mb-2 mt-2 text-xs font-black uppercase tracking-[0.18em] text-slate-400">Survey Analytics</div>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-6">
            <StatCard label="Today's Visits" value={s?.total_entries ?? 0} helper="All captured RCPA entries" icon={MapPinned} />
            <StatCard label="Submitted Surveys" value={s?.submitted ?? 0} helper="Final records captured by the field team" icon={FileText} />
            <StatCard label="Draft Surveys" value={s?.draft ?? 0} helper="Still editable by the creator" icon={FileText} />
            <StatCard label="Retailers Covered" value={(s?.submitted ?? 0) + (s?.archived ?? 0)} helper="Linked master coverage" icon={Store} />
            <StatCard label="Doctors Added" value={s?.total_entries ?? 0} helper="Mapped from survey forms" icon={UserPlus} />
            <StatCard label="Archived" value={s?.archived ?? 0} helper={`${s?.draft ?? 0} drafts, ${s?.submitted ?? 0} submitted`} icon={Archive} />
          </div>
          <div className="mt-5 grid gap-5 xl:grid-cols-2">
            <ChartShell title="Product-wise Progress" subtitle="Completion trend by active product templates."><ProductProgressChart data={product.data ?? []} /></ChartShell>
            <ChartShell title="Team Performance" subtitle="Field staff submission volume and coverage."><TeamPerformanceChart data={team.data ?? []} /></ChartShell>
            <ChartShell title="Competitor Pricing Comparison" subtitle="MRP intelligence collected from the market."><CompetitorPriceChart data={competitor.data ?? []} /></ChartShell>
          </div>
        </>
      )}
    </AppShell>
  );
}
