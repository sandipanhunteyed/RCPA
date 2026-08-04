"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Clock, TriangleAlert, UserRound, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { InlineStat } from "@/components/dashboard/InlineStat";
import { fetchAttendance, fetchAttendanceSummary } from "@/lib/attendanceApi";
import { hasPermission } from "@/lib/permissions";
import type { UserMe } from "@/types/auth";

const STATUS_TONE: Record<string, "green" | "amber" | "slate" | "red"> = { present: "green", half_day: "amber", on_leave: "slate", absent: "red" };

function today() {
  return new Date().toLocaleDateString("en-CA");
}

function formatTime(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** Dashboard-only read of the existing Attendance feature -- reuses the same
 * /attendance and /attendance/summary endpoints the dedicated Attendance pages use. */
export function AttendanceOverview({ user }: { user: UserMe | undefined }) {
  const todayStr = today();
  const canView = hasPermission(user, "attendance.view");

  const summary = useQuery({ queryKey: ["dashboard-attendance-summary", todayStr], queryFn: () => fetchAttendanceSummary(todayStr), enabled: canView });
  const list = useQuery({
    queryKey: ["dashboard-attendance-today", todayStr],
    queryFn: () => fetchAttendance({ date_from: todayStr, date_to: todayStr, size: 200 }),
    enabled: canView,
  });

  if (!canView) return null;
  const s = summary.data;

  return (
    <Card className="flex flex-col p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="section-title">Attendance -- Today</h2>
          <p className="muted-copy">Who's punched in, on leave, or missing today.</p>
        </div>
        <Link href="/admin/attendance" className="text-xs font-bold text-brand-700 underline">
          View Full Attendance
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-5">
        <InlineStat label="Present" value={s?.present ?? 0} icon={UserRound} />
        <InlineStat label="Late" value={s?.late ?? 0} icon={TriangleAlert} />
        <InlineStat label="On Leave" value={s?.on_leave ?? 0} icon={Clock} />
        <InlineStat label="Absent" value={s?.absent ?? 0} icon={TriangleAlert} />
        <InlineStat label="Employees" value={s?.scoped_employees ?? 0} icon={Users} />
      </div>

      <div className="mt-5">
        {list.isLoading ? (
          <p className="text-sm text-slate-500">Loading today's attendance...</p>
        ) : !list.data?.items.length ? (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">No attendance recorded yet today.</p>
        ) : (
          <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-100">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                <tr>
                  <th className="p-3">Employee</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Punch In</th>
                  <th className="p-3">Punch Out</th>
                  <th className="p-3">Hours</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((record) => (
                  <tr key={record.id} className="border-t border-slate-100">
                    <td className="p-3 font-bold text-slate-800">{record.user_name ?? "Unknown"}</td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        {record.is_late && <Badge tone="amber">Late</Badge>}
                        <Badge tone={STATUS_TONE[record.status] ?? "slate"}>{record.status.replace("_", " ")}</Badge>
                      </div>
                    </td>
                    <td className="p-3 text-slate-600">{formatTime(record.punch_in_at)}</td>
                    <td className="p-3 text-slate-600">{formatTime(record.punch_out_at)}</td>
                    <td className="p-3 text-slate-600">{record.total_hours ? `${Number(record.total_hours).toFixed(1)}h` : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}
