"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  FileText,
  Lock,
  MapPin,
  Receipt,
  Stethoscope,
  Target,
  Unlock,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { AttendanceOverview } from "@/components/dashboard/AttendanceOverview";
import { CompetitorPriceChart } from "@/components/dashboard/CompetitorPriceChart";
import { OrderFulfilmentOverview } from "@/components/dashboard/OrderFulfilmentOverview";
import { OrdersOverview } from "@/components/dashboard/OrdersOverview";
import { ProductProgressChart } from "@/components/dashboard/ProductProgressChart";
import { StatCard } from "@/components/dashboard/StatCard";
import { TeamPerformanceChart } from "@/components/dashboard/TeamPerformanceChart";
import { VisitsDashboardSummary } from "@/components/retailer-visits/VisitsDashboardSummary";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import { me } from "@/lib/auth";
import type { ChartPoint, DashboardSummary } from "@/types/dashboard";

function ChartShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h2 className="section-title">{title}</h2>
        <p className="muted-copy">{subtitle}</p>
      </div>
      {children}
    </Card>
  );
}

const ADMIN_LINKS = [
  { href: "/doctors", label: "Doctors", icon: Stethoscope, tone: "bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300 dark:group-hover:bg-indigo-500/30" },
  { href: "/visits", label: "Visits", icon: MapPin, tone: "bg-sky-50 text-sky-600 group-hover:bg-sky-100 dark:bg-sky-500/20 dark:text-sky-300 dark:group-hover:bg-sky-500/30" },
  { href: "/camps", label: "OPD Camps", icon: ClipboardCheck, tone: "bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100 dark:bg-emerald-500/20 dark:text-emerald-300 dark:group-hover:bg-emerald-500/30" },
  { href: "/meetings", label: "Meetings", icon: FileText, tone: "bg-violet-50 text-violet-600 group-hover:bg-violet-100 dark:bg-violet-500/20 dark:text-violet-300 dark:group-hover:bg-violet-500/30" },
  { href: "/doctor-brf", label: "Doctor BRF", icon: FileText, tone: "bg-amber-50 text-amber-600 group-hover:bg-amber-100 dark:bg-amber-500/20 dark:text-amber-300 dark:group-hover:bg-amber-500/30" },
  { href: "/campaign-qr", label: "Campaign QR", icon: ClipboardCheck, tone: "bg-rose-50 text-rose-600 group-hover:bg-rose-100 dark:bg-rose-500/20 dark:text-rose-300 dark:group-hover:bg-rose-500/30" },
  { href: "/party-billing", label: "Party Billing", icon: Receipt, tone: "bg-teal-50 text-teal-600 group-hover:bg-teal-100 dark:bg-teal-500/20 dark:text-teal-300 dark:group-hover:bg-teal-500/30" },
  { href: "/mr-targets", label: "MR Targets", icon: Target, tone: "bg-fuchsia-50 text-fuchsia-600 group-hover:bg-fuchsia-100 dark:bg-fuchsia-500/20 dark:text-fuchsia-300 dark:group-hover:bg-fuchsia-500/30" },
  { href: "/stock-statement", label: "SSS (Stock & Sales)", icon: FileSpreadsheet, tone: "bg-cyan-50 text-cyan-600 group-hover:bg-cyan-100 dark:bg-cyan-500/20 dark:text-cyan-300 dark:group-hover:bg-cyan-500/30" },
  { href: "/reports", label: "Reports", icon: MapPin, tone: "bg-blue-50 text-blue-600 group-hover:bg-blue-100 dark:bg-blue-500/20 dark:text-blue-300 dark:group-hover:bg-blue-500/30" },
  { href: "/admin/attendance", label: "Attendance Lock", icon: Clock, tone: "bg-orange-50 text-orange-600 group-hover:bg-orange-100 dark:bg-orange-500/20 dark:text-orange-300 dark:group-hover:bg-orange-500/30" },
];

const MR_LINKS = [
  { href: "/attendance", label: "My Attendance", icon: Clock, tone: "bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100 dark:bg-emerald-500/20 dark:text-emerald-300 dark:group-hover:bg-emerald-500/30" },
  { href: "/visits", label: "Visits", icon: MapPin, tone: "bg-sky-50 text-sky-600 group-hover:bg-sky-100 dark:bg-sky-500/20 dark:text-sky-300 dark:group-hover:bg-sky-500/30" },
  { href: "/nearby", label: "Nearby Locations", icon: MapPin, tone: "bg-teal-50 text-teal-600 group-hover:bg-teal-100 dark:bg-teal-500/20 dark:text-teal-300 dark:group-hover:bg-teal-500/30" },
  { href: "/doctors", label: "Doctors", icon: Stethoscope, tone: "bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300 dark:group-hover:bg-indigo-500/30" },
  { href: "/camps", label: "OPD Camps", icon: ClipboardCheck, tone: "bg-violet-50 text-violet-600 group-hover:bg-violet-100 dark:bg-violet-500/20 dark:text-violet-300 dark:group-hover:bg-violet-500/30" },
  { href: "/meetings", label: "Meetings", icon: FileText, tone: "bg-amber-50 text-amber-600 group-hover:bg-amber-100 dark:bg-amber-500/20 dark:text-amber-300 dark:group-hover:bg-amber-500/30" },
  { href: "/campaign-qr", label: "Campaign QR", icon: ClipboardCheck, tone: "bg-rose-50 text-rose-600 group-hover:bg-rose-100 dark:bg-rose-500/20 dark:text-rose-300 dark:group-hover:bg-rose-500/30" },
  { href: "/ta-expenses", label: "TA / Expenses", icon: Receipt, tone: "bg-orange-50 text-orange-600 group-hover:bg-orange-100 dark:bg-orange-500/20 dark:text-orange-300 dark:group-hover:bg-orange-500/30" },
  { href: "/leave-requests", label: "Leave Requests", icon: FileText, tone: "bg-cyan-50 text-cyan-600 group-hover:bg-cyan-100 dark:bg-cyan-500/20 dark:text-cyan-300 dark:group-hover:bg-cyan-500/30" },
  { href: "/mr-targets", label: "MR Targets", icon: Target, tone: "bg-fuchsia-50 text-fuchsia-600 group-hover:bg-fuchsia-100 dark:bg-fuchsia-500/20 dark:text-fuchsia-300 dark:group-hover:bg-fuchsia-500/30" },
];

export default function DashboardPage() {
  const authUser = useQuery({ queryKey: ["me"], queryFn: me });
  const isAdmin = authUser.data?.role === "admin" || authUser.data?.role === "super_admin";
  const isManager = authUser.data?.role === "manager";
  const isFieldStaff = authUser.data?.role === "field_staff";
  const currentMonth = new Date().toISOString().slice(0, 7);

  const summary = useQuery({
    queryKey: ["summary"],
    queryFn: () => api<DashboardSummary>("/dashboard/summary"),
    enabled: isAdmin,
  });
  const product = useQuery({
    queryKey: ["product-progress"],
    queryFn: () => api<ChartPoint[]>("/dashboard/product-progress"),
    enabled: isAdmin,
  });
  const team = useQuery({
    queryKey: ["team-performance"],
    queryFn: () => api<ChartPoint[]>("/dashboard/team-performance"),
    enabled: isAdmin || isManager,
  });
  const competitor = useQuery({
    queryKey: ["competitor-price"],
    queryFn: () => api<ChartPoint[]>("/dashboard/competitor-price-comparison"),
    enabled: isAdmin,
  });

  const lockInfo = useQuery({
    queryKey: ["attendance-lock"],
    queryFn: () =>
      api<{
        attendance_lock_enabled: boolean;
        attendance_lock_time: string;
        current_local_time: string;
        is_currently_locked: boolean;
      }>("/attendance/lock-settings"),
  });

  const camps = useQuery({ queryKey: ["dash-camps"], queryFn: () => api<{ id: string; patients_attended: number }[]>("/doctor-camps") });
  const calls = useQuery({ queryKey: ["dash-calls"], queryFn: () => api<{ id: string }[]>("/doctor-calls") });
  const brfs = useQuery({ queryKey: ["dash-brfs"], queryFn: () => api<{ id: string; status: string }[]>("/doctor-brfs") });
  const geotags = useQuery({
    queryKey: ["dash-geotags"],
    queryFn: () => api<{ id: string; location_verification_status: string | null }[]>("/doctor-practice-locations/geotags/queue"),
    enabled: isAdmin || isManager,
  });
  const bills = useQuery({
    queryKey: ["dash-bills", currentMonth],
    queryFn: () => api<{ total_amount: string | number; balance_amount: string | number }[]>(`/party-bills?month=${currentMonth}&auto_generate=true`),
    enabled: isAdmin || isManager,
  });
  const taClaims = useQuery({
    queryKey: ["dash-ta"],
    queryFn: () => api<{ total_amount: string | number; status: string }[]>("/ta-expenses"),
    enabled: isFieldStaff,
  });
  const targets = useQuery({ queryKey: ["dash-targets", currentMonth], queryFn: () => api<{ target_quantity: string | number; received_quantity: string | number }[]>(`/mr-targets?month=${currentMonth}`) });

  const s = summary.data;
  const pendingBrfs = (brfs.data ?? []).filter((b) => b.status === "pending").length;
  const pendingGeotags = (geotags.data ?? []).filter((g) => !g.location_verification_status || g.location_verification_status === "pending" || g.location_verification_status === "unverified").length;
  const totalBilling = (bills.data ?? []).reduce((sum, b) => sum + Number(b.total_amount || 0), 0);
  const totalTargetQty = (targets.data ?? []).reduce((sum, t) => sum + Number(t.target_quantity || 0), 0);
  const totalReceivedQty = (targets.data ?? []).reduce((sum, t) => sum + Number(t.received_quantity || 0), 0);
  const targetPct = totalTargetQty > 0 ? ((totalReceivedQty / totalTargetQty) * 100).toFixed(0) : "0";

  return (
    <AppShell>
      <div className="space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-2xl border border-brand-200/70 bg-gradient-to-r from-brand-50/80 via-white to-sky-50/80 p-5 shadow-sm dark:border-slate-300 dark:from-brand-50/40 dark:via-slate-100 dark:to-sky-50/40 dark:shadow-none"
        >
          <PageHeader
            title={isFieldStaff ? "MR Field Dashboard" : "RCPA Operations Dashboard"}
            description={
              isFieldStaff
                ? "Your daily attendance, retailer visits, doctor calls, TA claims, and monthly targets."
                : "Complete field force, doctor operations, attendance lock, party billing, targets, and RCPA analytics."
            }
            meta={
              <p className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-brand-600 dark:text-brand-700">
                <span className="inline-block size-2 animate-pulse rounded-full bg-emerald-500" />
                {isFieldStaff ? "Field Workspace" : "Command Centre"}
              </p>
            }
            actions={
              lockInfo.data && (
                <Link
                  href={isFieldStaff ? "/attendance" : "/admin/attendance"}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold shadow-sm transition hover:scale-[1.02] ${
                    lockInfo.data.is_currently_locked
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-emerald-200 bg-emerald-50 text-emerald-800"
                  }`}
                >
                  {lockInfo.data.is_currently_locked ? <Lock size={14} /> : <Unlock size={14} />}
                  <span>
                    Attendance {lockInfo.data.is_currently_locked ? "Locked" : "Open"} (Cutoff {lockInfo.data.attendance_lock_time} IST)
                  </span>
                </Link>
              )
            }
          />
        </motion.div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Doctor Calls & Camps"
            value={`${calls.data?.length ?? 0} / ${camps.data?.length ?? 0}`}
            helper={`${(camps.data ?? []).reduce((a, c) => a + (c.patients_attended || 0), 0)} camp patients attended`}
            icon={Stethoscope}
            accent="indigo"
            delay={0.04}
          />
          {isFieldStaff ? (
            <StatCard
              label="My TA / Expenses"
              value={`Rs. ${(taClaims.data ?? []).reduce((s, c) => s + Number(c.total_amount || 0), 0).toFixed(0)}`}
              helper={`${(taClaims.data ?? []).filter((c) => c.status === "pending").length} pending approval`}
              icon={Receipt}
              accent="amber"
              delay={0.09}
            />
          ) : (
            <StatCard
              label="Pending Approvals"
              value={pendingGeotags + pendingBrfs}
              helper={`${pendingGeotags} geotags · ${pendingBrfs} doctor BRFs`}
              icon={ClipboardCheck}
              accent="amber"
              delay={0.09}
            />
          )}
          {isFieldStaff ? (
            <StatCard
              label="Attendance Cutoff"
              value={`${lockInfo.data?.attendance_lock_time ?? "10:30"} IST`}
              helper={lockInfo.data?.is_currently_locked ? "Locked — contact manager" : "Open for punch-in"}
              icon={Clock}
              accent="emerald"
              delay={0.14}
            />
          ) : (
            <StatCard
              label={`Party Billing (${currentMonth})`}
              value={`Rs. ${totalBilling.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`}
              helper={`${bills.data?.length ?? 0} monthly party bills`}
              icon={Receipt}
              accent="emerald"
              delay={0.14}
            />
          )}
          <StatCard
            label={`MR Target (${currentMonth})`}
            value={`${targetPct}%`}
            helper={`${totalReceivedQty} / ${totalTargetQty} units received`}
            icon={Target}
            accent="violet"
            delay={0.19}
          />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          <Card className="p-4">
            <div className="mb-3 text-xs font-black uppercase tracking-wider text-slate-400">Quick Access</div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
              {(isFieldStaff ? MR_LINKS : ADMIN_LINKS).map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.div
                    key={item.href}
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.25, delay: 0.24 + idx * 0.025 }}
                    whileHover={{ y: -3, scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    <Link
                      href={item.href}
                      className="group flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-slate-200/80 bg-white p-3 text-center text-xs font-semibold text-slate-700 shadow-sm transition hover:border-indigo-200 hover:shadow-md dark:border-slate-300 dark:bg-slate-50 dark:text-slate-800 dark:hover:border-brand-400"
                    >
                      <span className={`grid size-9 place-items-center rounded-xl transition-transform duration-200 group-hover:scale-110 ${item.tone}`}>
                        <Icon size={17} />
                      </span>
                      <span>{item.label}</span>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          </Card>
        </motion.div>

        {(isAdmin || isManager) && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="grid gap-4 lg:grid-cols-2"
          >
            <AttendanceOverview user={authUser.data} />
            <OrdersOverview user={authUser.data} />
          </motion.div>
        )}

        {isAdmin && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="grid gap-4 lg:grid-cols-2"
          >
            <ChartShell title="Team Performance" subtitle="Field staff submission volume and coverage.">
              <TeamPerformanceChart data={team.data ?? []} />
            </ChartShell>
            <ChartShell title="Product RCPA Progress" subtitle="Recorded RCPA activity by product.">
              <ProductProgressChart data={product.data ?? []} />
            </ChartShell>
          </motion.div>
        )}

        {isManager && !isAdmin && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.4, ease: [0.22, 1, 0.36, 1] }}
          >
            <ChartShell title="Team Performance" subtitle="Field staff submission volume and coverage.">
              <TeamPerformanceChart data={team.data ?? []} />
            </ChartShell>
          </motion.div>
        )}
      </div>
    </AppShell>
  );
}
