"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, TriangleAlert, UserRound } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/PageHeader";
import { SummaryCards, type SummaryCardItem } from "@/components/shared/SummaryCards";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { SlideOverDrawer } from "@/components/shared/SlideOverDrawer";
import { PageHelp } from "@/components/shared/PageHelp";
import { MasterSearchSelect } from "@/components/shared/MasterSearchSelect";
import { api, pageUrl } from "@/lib/api";
import { fetchAttendance, fetchAttendanceSummary, markAttendance } from "@/lib/attendanceApi";
import { useTerritories } from "@/lib/visitMasterOptions";
import type { AttendanceStatus } from "@/types/attendance";
import type { Page as PageType } from "@/types/master";

type UserOption = { id: string; name: string; email: string };

const STATUS_OPTIONS: { value: AttendanceStatus | ""; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "present", label: "Present" },
  { value: "half_day", label: "Half Day" },
  { value: "on_leave", label: "On Leave" },
  { value: "absent", label: "Absent" },
];

const STATUS_TONE: Record<string, "green" | "amber" | "slate" | "red"> = { present: "green", half_day: "amber", on_leave: "slate", absent: "red" };

function today() {
  return new Date().toLocaleDateString("en-CA");
}

function formatTime(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export default function AdminAttendancePage() {
  const qc = useQueryClient();
  const [date, setDate] = useState(today());
  const [userId, setUserId] = useState("");
  const [territoryId, setTerritoryId] = useState("");
  const [status, setStatus] = useState<AttendanceStatus | "">("");
  const [markOpen, setMarkOpen] = useState(false);
  const [markStatus, setMarkStatus] = useState<AttendanceStatus>("on_leave");
  const [markUserId, setMarkUserId] = useState("");
  const [markRemarks, setMarkRemarks] = useState("");
  const [lockTimeInput, setLockTimeInput] = useState("10:30");
  const [lockEnabledInput, setLockEnabledInput] = useState(true);
  const [unlockUserId, setUnlockUserId] = useState("");

  const lockInfo = useQuery({
    queryKey: ["attendance-lock"],
    queryFn: async () => {
      const res = await api<{
        attendance_lock_enabled: boolean;
        attendance_lock_time: string;
        current_local_time: string;
        is_currently_locked: boolean;
      }>("/attendance/lock-settings");
      setLockTimeInput(res.attendance_lock_time);
      setLockEnabledInput(res.attendance_lock_enabled);
      return res;
    },
  });

  const saveLock = useMutation({
    mutationFn: () =>
      api("/attendance/lock-settings", {
        method: "PUT",
        body: JSON.stringify({ attendance_lock_enabled: lockEnabledInput, attendance_lock_time: lockTimeInput }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attendance-lock"] });
      toast({ title: "Lock settings saved", tone: "success" });
    },
    onError: (err) => toast({ title: "Failed to save lock settings", description: err instanceof Error ? err.message : "Error", tone: "error" }),
  });

  const unlockUser = useMutation({
    mutationFn: (uid: string) =>
      api("/attendance/unlock", {
        method: "POST",
        body: JSON.stringify({ user_id: uid, attendance_date: date }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attendance-list"] });
      setUnlockUserId("");
      toast({ title: "Attendance unlocked for user", tone: "success" });
    },
    onError: (err) => toast({ title: "Failed to unlock", description: err instanceof Error ? err.message : "Error", tone: "error" }),
  });

  const territories = useTerritories();
  // Used for the Employee filter dropdown and the Mark Attendance picker -- row display names
  // come straight from the attendance API response (record.user_name), not from this list.
  const users = useQuery({ queryKey: ["users", "attendance-filter"], queryFn: () => api<PageType<UserOption>>(pageUrl("/users", { size: 200 })) });

  const summary = useQuery({ queryKey: ["attendance-summary", date], queryFn: () => fetchAttendanceSummary(date) });
  const list = useQuery({
    queryKey: ["attendance-list", date, userId, territoryId, status],
    queryFn: () => fetchAttendance({ date_from: date, date_to: date, user_id: userId || undefined, territory_id: territoryId || undefined, status: status || undefined, size: 100 }),
  });

  const mark = useMutation({
    mutationFn: markAttendance,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attendance-summary"] });
      qc.invalidateQueries({ queryKey: ["attendance-list"] });
      setMarkOpen(false);
      setMarkUserId("");
      setMarkRemarks("");
      toast({ title: "Attendance updated", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not update attendance", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const summaryItems: SummaryCardItem[] = [
    { key: "present", label: "Present", value: summary.data?.present ?? 0, tone: "success" },
    { key: "half-day", label: "Half Day", value: summary.data?.half_day ?? 0, tone: "warning" },
    { key: "on-leave", label: "On Leave", value: summary.data?.on_leave ?? 0 },
    { key: "absent", label: "Marked Absent", value: summary.data?.absent ?? 0, tone: "danger" },
    { key: "late", label: "Late Arrivals", value: summary.data?.late ?? 0, tone: "warning" },
  ];

  return (
    <AppShell>
      <div className="space-y-5">
        <PageHeader
          title="Attendance"
          description="Who punched in, who's late, and who needs a manual correction."
          meta={<p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Operations</p>}
          actions={
            <Button type="button" variant="secondary" onClick={() => setMarkOpen(true)}>
              <Clock size={15} /> Mark Attendance
            </Button>
          }
        />

        <PageHelp
          purpose="A day-by-day view of every employee's attendance -- punch times, status, and lateness -- plus a manual override for leave or corrections."
          workflow={["Pick a date", "Filter by employee, territory or status if needed", "Use Mark Attendance for leave or corrections that can't come from a punch"]}
          nextStep="For trends over time, use the Attendance Report under Reports."
        />

        <label className="block max-w-[220px] text-sm">
          <span className="text-xs text-slate-500">Date</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>

        <SummaryCards items={summaryItems} />

        <Card className="p-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={lockEnabledInput}
                  onChange={(e) => setLockEnabledInput(e.target.checked)}
                />
                <span>Lock Attendance at</span>
              </label>
              <input
                type="time"
                value={lockTimeInput}
                onChange={(e) => setLockTimeInput(e.target.value)}
                className="w-32 rounded border px-2 py-1 text-sm"
              />
              <Button type="button" onClick={() => saveLock.mutate()} disabled={saveLock.isPending}>
                Save Lock Time
              </Button>
              {lockInfo.data && (
                <span className="text-xs text-muted-foreground">
                  Current IST: {lockInfo.data.current_local_time} ({lockInfo.data.is_currently_locked ? "Locked" : "Open"})
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <select
                value={unlockUserId}
                onChange={(e) => setUnlockUserId(e.target.value)}
                className="rounded border px-2 py-1 text-sm"
              >
                <option value="">Unlock user for {date}...</option>
                {(users.data?.items ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
               
                variant="secondary"
                disabled={!unlockUserId || unlockUser.isPending}
                onClick={() => unlockUser.mutate(unlockUserId)}
              >
                Unlock
              </Button>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-3">
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Territory</span>
              <select value={territoryId} onChange={(event) => setTerritoryId(event.target.value)}>
                <option value="">All territories</option>
                {(territories.data ?? []).map((territory) => (
                  <option key={territory.id} value={territory.id}>{String(territory.area ?? territory.name)}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Employee</span>
              <select value={userId} onChange={(event) => setUserId(event.target.value)}>
                <option value="">All employees</option>
                {(users.data?.items ?? []).map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Status</span>
              <select value={status} onChange={(event) => setStatus(event.target.value as AttendanceStatus | "")}>
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
          </div>
        </Card>

        <Card className="overflow-hidden">
          {list.isLoading ? (
            <div className="p-6"><LoadingState rows={5} /></div>
          ) : list.isError ? (
            <div className="p-6"><ErrorState description="Could not load attendance right now." onRetry={() => list.refetch()} /></div>
          ) : !list.data?.items.length ? (
            <div className="p-6">
              <EmptyState icon={Clock} title="No attendance recorded for this filter yet" description="Employees show up here once they punch in, or after you mark their attendance manually." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm dark:bg-surface">
                  <tr>
                    <th className="p-4">Employee</th>
                    <th className="p-4">Punch In &amp; Location</th>
                    <th className="p-4">Punch Out &amp; Location</th>
                    <th className="p-4">Device IMEI</th>
                    <th className="p-4">Hours</th>
                    <th className="p-4">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((record) => {
                    return (
                      <tr key={record.id} className="border-t border-slate-100">
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <div className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700"><UserRound size={16} /></div>
                            <span className="font-bold text-slate-800">{record.user_name ?? "Unknown"}</span>
                          </div>
                        </td>
                        <td className="p-4 text-slate-600">
                          <div>{formatTime(record.punch_in_at)}</div>
                          {record.punch_in_latitude != null && record.punch_in_longitude != null && (
                            <a
                              href={`https://maps.google.com/?q=${record.punch_in_latitude},${record.punch_in_longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] font-mono text-brand-600 hover:underline"
                            >
                              {Number(record.punch_in_latitude).toFixed(4)}, {Number(record.punch_in_longitude).toFixed(4)}
                            </a>
                          )}
                        </td>
                        <td className="p-4 text-slate-600">
                          <div>{formatTime(record.punch_out_at)}</div>
                          {record.punch_out_latitude != null && record.punch_out_longitude != null && (
                            <a
                              href={`https://maps.google.com/?q=${record.punch_out_latitude},${record.punch_out_longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] font-mono text-brand-600 hover:underline"
                            >
                              {Number(record.punch_out_latitude).toFixed(4)}, {Number(record.punch_out_longitude).toFixed(4)}
                            </a>
                          )}
                        </td>
                        <td className="p-4 font-mono text-xs text-slate-600">
                          {record.punch_in_device_imei || record.punch_out_device_imei || "-"}
                        </td>
                        <td className="p-4 text-slate-600">{record.total_hours ? `${Number(record.total_hours).toFixed(1)}h` : "-"}</td>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            {record.is_late && (
                              <Badge tone="amber">
                                <TriangleAlert size={11} className="mr-1 inline" /> Late
                              </Badge>
                            )}
                            <Badge tone={STATUS_TONE[record.status] ?? "slate"}>{record.status.replace("_", " ")}</Badge>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <SlideOverDrawer
        open={markOpen}
        title="Mark Attendance"
        description="For leave, or a correction that can't come from a punch."
        onClose={() => setMarkOpen(false)}
        width="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setMarkOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!markUserId || mark.isPending}
              onClick={() => mark.mutate({ user_id: markUserId, attendance_date: date, status: markStatus, remarks: markRemarks || undefined })}
            >
              {mark.isPending ? "Saving..." : "Save"}
            </Button>
          </div>
        }
      >
        <MasterSearchSelect
          label="Employee"
          value={markUserId}
          onChange={setMarkUserId}
          options={(users.data?.items ?? []).map((item) => ({ id: item.id, label: item.name, hint: item.email }))}
          isLoading={users.isLoading}
          isError={users.isError}
          placeholder="Select an employee"
          allowEmpty={false}
          required
        />
        <label className="block text-sm">
          <span className="text-xs text-slate-500">Status</span>
          <select value={markStatus} onChange={(event) => setMarkStatus(event.target.value as AttendanceStatus)}>
            <option value="present">Present</option>
            <option value="half_day">Half Day</option>
            <option value="on_leave">On Leave</option>
            <option value="absent">Absent</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-xs text-slate-500">Remarks</span>
          <textarea value={markRemarks} onChange={(event) => setMarkRemarks(event.target.value)} rows={3} placeholder="Optional" />
        </label>
      </SlideOverDrawer>
    </AppShell>
  );
}
