"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ClipboardList, Gauge, MapPinned } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fetchRetailerVisits } from "@/lib/retailerVisitApi";
import { isPendingMasterRequestStatus } from "@/lib/masterRequestPending";
import { listMyMasterRequests, listAdminMasterRequests } from "@/lib/masterRequestsApi";
import { hasPermission } from "@/lib/permissions";
import { useSystemReadiness } from "@/lib/systemReadiness";
import type { UserMe } from "@/types/auth";

function today() {
  return new Date().toLocaleDateString("en-CA");
}

function StatCard({ label, value, tone }: { label: string; value: number | string; tone?: "default" | "warning" | "danger" }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-black ${tone === "warning" ? "text-amber-600" : tone === "danger" ? "text-rose-600" : "text-brand-900"}`}>{value}</p>
    </Card>
  );
}

/** Business dashboard (Part 8) shown above the Retailer Visits table -- every number here comes
 * from the existing GET /retailer-visits and Master Request list endpoints (role-scoped
 * server-side already), never a new backend endpoint or a fabricated metric. */
export function VisitsDashboardSummary({ user }: { user: UserMe | undefined }) {
  const isFieldStaff = user?.role === "field_staff";
  const isManager = user?.role === "manager";
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const canReviewRequests = hasPermission(user, "master_requests.review") || hasPermission(user, "master_requests.view_team");
  const todayStr = today();

  const todayVisits = useQuery({
    queryKey: ["visits-dashboard", "today", todayStr],
    queryFn: () => fetchRetailerVisits({ visit_date_from: todayStr, visit_date_to: todayStr, size: 100 }),
  });
  const draftVisits = useQuery({ queryKey: ["visits-dashboard", "draft"], queryFn: () => fetchRetailerVisits({ status: "draft", size: 1 }) });
  const checkedInVisits = useQuery({ queryKey: ["visits-dashboard", "checked_in"], queryFn: () => fetchRetailerVisits({ status: "checked_in", size: 1 }) });
  const inProgressVisits = useQuery({ queryKey: ["visits-dashboard", "in_progress"], queryFn: () => fetchRetailerVisits({ status: "in_progress", size: 1 }) });
  const submittedTodayVisits = useQuery({
    queryKey: ["visits-dashboard", "submitted_today", todayStr],
    queryFn: () => fetchRetailerVisits({ status: "submitted", visit_date_from: todayStr, visit_date_to: todayStr, size: 1 }),
  });
  const cancelledVisits = useQuery({ queryKey: ["visits-dashboard", "cancelled"], queryFn: () => fetchRetailerVisits({ status: "cancelled", size: 1 }) });

  const myPendingRequests = useQuery({
    queryKey: ["visits-dashboard", "my-pending-requests"],
    queryFn: () => listMyMasterRequests({ size: 50 }),
  });
  const teamPendingRequests = useQuery({
    queryKey: ["visits-dashboard", "team-pending-requests"],
    queryFn: () => listAdminMasterRequests({ status: "submitted", size: 1 }),
    enabled: canReviewRequests,
  });

  const readiness = useSystemReadiness();

  const inProgressTotal = (checkedInVisits.data?.total ?? 0) + (inProgressVisits.data?.total ?? 0);
  const myPendingCount = (myPendingRequests.data?.items ?? []).filter((item) => isPendingMasterRequestStatus(item.status)).length;

  // location_source isn't on the list item shape, so we use retailer_distance_meters (only ever
  // populated when a real GPS check-in was compared against the retailer's verified master
  // location) as the available, genuine compliance signal instead of a fabricated one.
  const gpsEligible = (todayVisits.data?.items ?? []).filter((item) => item.status !== "draft");
  const gpsWithDistance = gpsEligible.filter((item) => item.retailer_distance_meters !== null && item.retailer_distance_meters !== undefined);
  const gpsCompliancePercent = gpsEligible.length ? Math.round((gpsWithDistance.length / gpsEligible.length) * 100) : null;

  return (
    <div className="space-y-4">
      {!readiness.isLoading && !readiness.overallReady && (isAdmin || isManager) && (
        <Card className="border-rose-200 bg-rose-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-rose-700">
              <AlertTriangle size={16} aria-hidden="true" />
              <span className="font-bold">Configuration incomplete: {readiness.blockingIssues.map((item) => item.label).join(", ")} still missing.</span>
            </div>
            <Link href="/admin/system-readiness">
              <Button type="button" variant="secondary">
                View Readiness
              </Button>
            </Link>
          </div>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Today's Visits" value={todayVisits.data?.total ?? 0} />
        <StatCard label="Draft Visits" value={draftVisits.data?.total ?? 0} />
        <StatCard label="In Progress" value={inProgressTotal} />
        <StatCard label="Submitted Today" value={submittedTodayVisits.data?.total ?? 0} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Cancelled" value={cancelledVisits.data?.total ?? 0} tone={cancelledVisits.data?.total ? "warning" : "default"} />
        <StatCard label={isFieldStaff ? "My Pending Requests" : "Pending Master Requests"} value={isFieldStaff || !canReviewRequests ? myPendingCount : teamPendingRequests.data?.total ?? 0} tone="warning" />
        <Card className="p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-400">GPS Compliance (Today)</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-black text-brand-900">
            <Gauge size={20} className="text-brand-600" aria-hidden="true" />
            {gpsCompliancePercent === null ? "-" : `${gpsCompliancePercent}%`}
          </p>
          <p className="mt-1 text-xs text-slate-400">Share of today&apos;s checked-in visits with a verified GPS distance reading.</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-400">Configuration Status</p>
          <div className="mt-1 flex items-center gap-2">
            {readiness.isLoading ? (
              <span className="text-sm text-slate-400">Checking...</span>
            ) : readiness.overallReady ? (
              <Badge tone="green">
                <span className="flex items-center gap-1">
                  <CheckCircle2 size={13} /> System Ready
                </span>
              </Badge>
            ) : (
              <Badge tone="red">Setup Incomplete</Badge>
            )}
            {isAdmin && (
              <Link href="/admin/system-readiness" className="text-xs font-bold text-brand-700 underline">
                Details
              </Link>
            )}
          </div>
        </Card>
      </div>

      {(isAdmin || isManager) && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <ClipboardList size={16} className="text-brand-600" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-700">{isAdmin ? "Full Setup & Configuration" : "Team Configuration Health"}</p>
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <>
                <Link href="/admin/setup-wizard">
                  <Button type="button" variant="secondary">
                    Setup Wizard
                  </Button>
                </Link>
                <Link href="/admin/system-readiness">
                  <Button type="button" variant="secondary">
                    System Readiness
                  </Button>
                </Link>
                <Link href="/admin/masters">
                  <Button type="button" variant="secondary">
                    <MapPinned size={14} /> Master Data
                  </Button>
                </Link>
              </>
            )}
            {canReviewRequests && (
              <Link href="/admin/master-requests">
                <Button type="button" variant="secondary">
                  Pending Reviews
                </Button>
              </Link>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
