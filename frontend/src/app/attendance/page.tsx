"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Clock, LogIn, LogOut } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHelp } from "@/components/shared/PageHelp";
import { captureLocation, geoErrorMessage, GeoCaptureError, type GeoCaptureResult } from "@/lib/geo";
import { api } from "@/lib/api";
import { fetchMyAttendance, punchIn, punchOut } from "@/lib/attendanceApi";
import type { AttendancePunchPayload } from "@/types/attendance";

function toPunchPayload(location: GeoCaptureResult): AttendancePunchPayload {
  return {
    latitude: location.latitude,
    longitude: location.longitude,
    accuracy_meters: location.accuracy,
    location_source: "gps",
    permission_state: location.permissionState,
    heading: location.heading,
    speed: location.speed,
    altitude: location.altitude,
  };
}

function formatTime(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

const STATUS_TONE: Record<string, "green" | "amber" | "slate" | "red"> = { present: "green", half_day: "amber", on_leave: "slate", absent: "red" };

export default function AttendancePage() {
  const qc = useQueryClient();
  const [capturing, setCapturing] = useState<"in" | "out" | null>(null);

  const history = useQuery({ queryKey: ["my-attendance"], queryFn: () => fetchMyAttendance({ size: 31 }) });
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
  const today = history.data?.items[0];
  const todayIso = new Date().toLocaleDateString("en-CA");
  const isToday = today?.attendance_date === todayIso;
  const hasPunchedInToday = isToday && Boolean(today?.punch_in_at);
  const hasPunchedOutToday = isToday && Boolean(today?.punch_out_at);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["my-attendance"] });

  const punchInMutation = useMutation({
    mutationFn: punchIn,
    onSuccess: () => {
      invalidate();
      toast({ title: "Day started", description: "Your check-in was recorded.", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not start your day", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });
  const punchOutMutation = useMutation({
    mutationFn: punchOut,
    onSuccess: () => {
      invalidate();
      toast({ title: "Day ended", description: "Your check-out was recorded.", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not end your day", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  async function handlePunch(kind: "in" | "out") {
    setCapturing(kind);
    try {
      const location = await captureLocation();
      const payload = toPunchPayload(location);
      if (kind === "in") await punchInMutation.mutateAsync(payload);
      else await punchOutMutation.mutateAsync(payload);
    } catch (error) {
      if (error instanceof GeoCaptureError) toast({ title: "Location needed", description: geoErrorMessage(error.kind), tone: "error" });
    } finally {
      setCapturing(null);
    }
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Operations</p>
          <h2 className="text-2xl font-black tracking-tight text-brand-900">My Attendance</h2>
          <p className="text-sm text-slate-500">Mark the start and end of your working day.</p>
        </div>

        <PageHelp
          purpose="Records when your working day starts and ends, with your location captured at each punch -- independent of which retailers you visit."
          workflow={["Tap Start Day when you begin work", "Tap End Day when you finish", "Your admin can see this in the Attendance report"]}
          nextStep="You can only punch in or out once per day. Contact your manager if you need a correction."
        />

        <Card className="p-6 text-center">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700">
            <Clock size={26} />
          </div>
          <p className="text-sm text-slate-500">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
            <div>
              <p className="text-xs font-black uppercase text-slate-400">Start Day</p>
              <p className="text-lg font-black text-brand-900">{formatTime(isToday ? today?.punch_in_at ?? null : null)}</p>
            </div>
            <div>
              <p className="text-xs font-black uppercase text-slate-400">End Day</p>
              <p className="text-lg font-black text-brand-900">{formatTime(isToday ? today?.punch_out_at ?? null : null)}</p>
            </div>
            {isToday && today && <Badge tone={STATUS_TONE[today.status] ?? "slate"}>{today.status.replace("_", " ")}</Badge>}
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button
              type="button"
              disabled={hasPunchedInToday || capturing !== null || (Boolean(lockInfo.data?.is_currently_locked) && !today?.lock_overridden)}
              onClick={() => handlePunch("in")}
            >
              <LogIn size={16} /> {capturing === "in" ? "Getting location..." : "Start Day"}
            </Button>
            <Button type="button" variant="secondary" disabled={!hasPunchedInToday || hasPunchedOutToday || capturing !== null} onClick={() => handlePunch("out")}>
              <LogOut size={16} /> {capturing === "out" ? "Getting location..." : "End Day"}
            </Button>
          </div>
          {lockInfo.data?.attendance_lock_enabled && (
            <p className="mt-3 text-xs text-slate-600">
              Lock time: <strong>{lockInfo.data.attendance_lock_time} IST</strong> (Current: {lockInfo.data.current_local_time} IST)
              {lockInfo.data.is_currently_locked && !hasPunchedInToday ? " — Locked! Contact admin to unlock." : ""}
            </p>
          )}
          {hasPunchedInToday && !hasPunchedOutToday && (
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-amber-700">
              <AlertTriangle size={13} /> Don&apos;t forget to end your day before you sign off.
            </p>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 p-4">
            <h3 className="font-black text-brand-900">History</h3>
            <p className="text-sm text-slate-500">Your last 31 days.</p>
          </div>
          {history.isLoading ? (
            <div className="p-6 text-sm text-slate-500">Loading...</div>
          ) : history.isError ? (
            <div className="p-6 text-sm text-rose-600">Could not load your attendance history.</div>
          ) : !history.data?.items.length ? (
            <div className="p-8 text-center text-sm text-slate-500">No attendance recorded yet. Tap Start Day above to begin.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.data.items.map((record) => (
                <div key={record.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="font-bold text-slate-800">{formatDate(record.attendance_date)}</p>
                    <p className="text-xs text-slate-500">
                      {formatTime(record.punch_in_at)} - {formatTime(record.punch_out_at)}
                      {record.total_hours ? ` (${Number(record.total_hours).toFixed(1)}h)` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {record.is_late && <Badge tone="amber">Late</Badge>}
                    <Badge tone={STATUS_TONE[record.status] ?? "slate"}>{record.status.replace("_", " ")}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
