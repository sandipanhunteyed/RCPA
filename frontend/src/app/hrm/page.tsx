"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  ReceiptIndianRupee,
  Search,
  ShieldCheck,
  Smartphone,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import type { AttendanceRecord } from "@/types/attendance";
import type { Page } from "@/types/master";

type TabKey =
  | "employees"
  | "attendance"
  | "leave"
  | "ta_expenses"
  | "payroll"
  | "holidays"
  | "device_imei"
  | "reminders"
  | "hr_settings";

type UserRow = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role?: string | null;
  is_active?: boolean;
};

type DeviceLockRow = {
  id: string;
  name: string;
  email: string;
  role: string | null;
  registered_device_imei: string | null;
  device_lock_enabled: boolean;
};

type LockSettings = {
  attendance_lock_enabled: boolean;
  attendance_lock_time: string;
  current_local_time: string;
  is_currently_locked: boolean;
  office_start_time: string;
  office_end_time: string;
  saturday_end_time: string;
  grace_late_minutes: number;
  grace_early_minutes: number;
  weekly_off_day: string;
};

type LeaveRow = {
  id: string;
  user_name?: string | null;
  leave_type?: string | null;
  start_date: string;
  end_date: string;
  reason?: string | null;
  status: string;
};

type HolidayRow = {
  id: string;
  name: string;
  holiday_date: string;
  description?: string | null;
};

type ReminderRow = {
  id: string;
  title: string;
  remind_at?: string | null;
  due_at?: string | null;
  priority?: string | null;
  status?: string | null;
  is_completed?: boolean;
};

type TaExpenseRow = {
  id: string;
  user_id: string;
  user_name: string | null;
  claim_date: string;
  travel_mode: string;
  from_place: string | null;
  to_place: string | null;
  distance_km: string | number;
  ta_amount: string | number;
  da_amount: string | number;
  other_amount: string | number;
  total_amount: string | number;
  remarks: string | null;
  status: "pending" | "approved" | "rejected";
  reviewed_by_name: string | null;
};

const TABS: { key: TabKey; label: string }[] = [
  { key: "employees", label: "Employees" },
  { key: "attendance", label: "Attendance" },
  { key: "leave", label: "Leave" },
  { key: "ta_expenses", label: "TA / Expenses" },
  { key: "payroll", label: "Payroll Summary" },
  { key: "holidays", label: "Holidays" },
  { key: "device_imei", label: "Device IMEI" },
  { key: "reminders", label: "Reminders" },
  { key: "hr_settings", label: "HR Settings" },
];

function fmtTime(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return "—";
  }
}

function toIstMinutes(iso: string | null | undefined): number | null {
  if (!iso) return null;
  try {
    const d = new Date(iso);
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const hh = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    const mm = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return hh * 60 + mm;
  } catch {
    return null;
  }
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || "10:30").split(":").map(Number);
  return (Number.isNaN(h) ? 10 : h) * 60 + (Number.isNaN(m) ? 30 : m);
}

function fmtMinDuration(mins: number): string {
  if (mins <= 0) return "—";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function getOfficeWindowForDate(dateStr: string, policy?: LockSettings) {
  const start = policy?.office_start_time || "10:30";
  const weekdayEnd = policy?.office_end_time || "19:00";
  const satEnd = policy?.saturday_end_time || "17:00";
  const d = new Date(`${dateStr}T00:00:00`);
  const isSat = !Number.isNaN(d.getTime()) && d.getDay() === 6;
  return { start, end: isSat ? satEnd : weekdayEnd };
}

function fmtCoords(lat: string | number | null | undefined, lng: string | number | null | undefined) {
  if (lat == null || lng == null || lat === "" || lng === "") return null;
  const la = Number(lat);
  const ln = Number(lng);
  if (Number.isNaN(la) || Number.isNaN(ln)) return null;
  return { lat: la, lng: ln, label: `${la.toFixed(6)}, ${ln.toFixed(6)}`, href: `https://maps.google.com/?q=${la},${ln}` };
}

function LocationAddressLink({ lat, lng }: { lat: string | number | null | undefined; lng: string | number | null | undefined }) {
  const coords = fmtCoords(lat, lng);
  const geoQ = useQuery({
    queryKey: ["rev-geo", coords ? coords.lat.toFixed(4) : "", coords ? coords.lng.toFixed(4) : ""],
    queryFn: () =>
      api<{ address?: string | null }>(
        `/geofence/reverse-geocode?lat=${encodeURIComponent(coords!.lat)}&lon=${encodeURIComponent(coords!.lng)}`
      ),
    enabled: Boolean(coords),
    staleTime: Infinity,
  });
  if (!coords) return <span className="text-slate-400">—</span>;
  const addr = geoQ.data?.address;
  return (
    <div className="space-y-0.5 max-w-[220px]">
      {addr && addr !== coords.label && (
        <div className="truncate text-[11px] font-medium text-slate-800" title={addr}>
          {addr}
        </div>
      )}
      <a
        href={coords.href}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-mono text-[11px] text-blue-600 hover:underline"
      >
        <MapPin className="h-3 w-3 shrink-0" />
        {coords.label}
      </a>
    </div>
  );
}

export default function HrmPage() {
  const qc = useQueryClient();
  const today = new Date().toLocaleDateString("en-CA");
  const currentMonth = today.slice(0, 7);

  const [activeTab, setActiveTab] = useState<TabKey>("attendance");

  // Attendance filters
  const [empSearch, setEmpSearch] = useState("");
  const [selectedEmpId, setSelectedEmpId] = useState("");
  const [month, setMonth] = useState(currentMonth);
  const [singleDate, setSingleDate] = useState("");
  const [fromDate, setFromDate] = useState(`${currentMonth}-01`);
  const [toDate, setToDate] = useState(today);
  const [statusFilter, setStatusFilter] = useState("");
  const [showAdminUnlock, setShowAdminUnlock] = useState(false);
  const [unlockUserId, setUnlockUserId] = useState("");
  const [unlockDate, setUnlockDate] = useState(today);
  const [unlockRemarks, setUnlockRemarks] = useState("Approved late punch-in / field work");

  const unlockAttendanceMutation = useMutation({
    mutationFn: () =>
      api("/attendance/unlock", {
        method: "POST",
        body: JSON.stringify({
          user_id: unlockUserId,
          attendance_date: unlockDate,
          remarks: unlockRemarks || "Admin unlocked via HRM Portal",
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hrm-attendance-list"] });
      toast({ title: "Attendance unlocked for employee", tone: "success" });
      setShowAdminUnlock(false);
    },
    onError: (e) => toast({ title: "Unlock failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  // TA / Expense claim form
  const [taDate, setTaDate] = useState(today);
  const [taMode, setTaMode] = useState("bike");
  const [taFrom, setTaFrom] = useState("");
  const [taTo, setTaTo] = useState("");
  const [taKm, setTaKm] = useState("0");
  const [taAmt, setTaAmt] = useState("0");
  const [daAmt, setDaAmt] = useState("0");
  const [otherAmt, setOtherAmt] = useState("0");
  const [taRemarks, setTaRemarks] = useState("");

  // Lock & Office Timings settings editor
  const [showLockEditor, setShowLockEditor] = useState(false);
  const [lockTimeDraft, setLockTimeDraft] = useState("10:30");
  const [lockEnabledDraft, setLockEnabledDraft] = useState(true);
  const [officeStartDraft, setOfficeStartDraft] = useState("10:30");
  const [officeEndDraft, setOfficeEndDraft] = useState("19:00");
  const [satEndDraft, setSatEndDraft] = useState("17:00");
  const [graceLateDraft, setGraceLateDraft] = useState(10);
  const [graceEarlyDraft, setGraceEarlyDraft] = useState(10);
  const [weeklyOffDraft, setWeeklyOffDraft] = useState("sun");

  // Device IMEI editor
  const [editingImeiId, setEditingImeiId] = useState<string | null>(null);
  const [imeiDraft, setImeiDraft] = useState("");

  const usersQ = useQuery({
    queryKey: ["hrm-users-all"],
    queryFn: () => api<Page<UserRow>>(pageUrl("/users", { size: 200 })),
  });

  const lockQ = useQuery({
    queryKey: ["hrm-lock-settings"],
    queryFn: async () => {
      const res = await api<LockSettings>("/attendance/lock-settings");
      setLockTimeDraft(res.attendance_lock_time || "10:30");
      setLockEnabledDraft(res.attendance_lock_enabled);
      setOfficeStartDraft(res.office_start_time || "10:30");
      setOfficeEndDraft(res.office_end_time || "19:00");
      setSatEndDraft(res.saturday_end_time || "17:00");
      setGraceLateDraft(res.grace_late_minutes ?? 10);
      setGraceEarlyDraft(res.grace_early_minutes ?? 10);
      setWeeklyOffDraft(res.weekly_off_day || "sun");
      return res;
    },
  });

  const attendanceQ = useQuery({
    queryKey: ["hrm-attendance-list", fromDate, toDate, selectedEmpId, statusFilter],
    queryFn: () =>
      api<Page<AttendanceRecord>>(
        pageUrl("/attendance", {
          date_from: fromDate || undefined,
          date_to: toDate || undefined,
          user_id: selectedEmpId || undefined,
          status: statusFilter || undefined,
          size: 100,
        })
      ),
  });

  const leavesQ = useQuery({
    queryKey: ["hrm-leaves-list"],
    queryFn: () => api<Page<LeaveRow>>(pageUrl("/leave-requests", { size: 50 })),
    enabled: activeTab === "leave" || activeTab === "attendance",
  });

  const holidaysQ = useQuery({
    queryKey: ["hrm-holidays-list"],
    queryFn: () => api<Page<HolidayRow>>(pageUrl("/holidays", { size: 100 })),
    enabled: activeTab === "holidays",
  });

  const deviceLocksQ = useQuery({
    queryKey: ["hrm-device-locks"],
    queryFn: () => api<DeviceLockRow[]>("/users/device-locks"),
    enabled: activeTab === "device_imei",
  });

  const remindersQ = useQuery({
    queryKey: ["hrm-reminders-list"],
    queryFn: () => api<Page<ReminderRow>>(pageUrl("/reminders", { size: 50 })),
    enabled: activeTab === "reminders",
  });

  const taExpensesQ = useQuery({
    queryKey: ["hrm-ta-expenses", fromDate, toDate, selectedEmpId],
    queryFn: () =>
      api<TaExpenseRow[]>(
        pageUrl("/ta-expenses", {
          date_from: fromDate || undefined,
          date_to: toDate || undefined,
          user_id: selectedEmpId || undefined,
        })
      ),
    enabled: activeTab === "ta_expenses" || activeTab === "payroll",
  });

  const usersList = usersQ.data?.items ?? [];
  const filteredUsers = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  }, [usersList, empSearch]);

  const attRows = useMemo(() => {
    const rows = attendanceQ.data?.items ?? [];
    const q = empSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => (r.user_name || "").toLowerCase().includes(q));
  }, [attendanceQ.data, empSearch]);

  const kpis = useMemo(() => {
    let present = 0;
    let late = 0;
    let lateInMins = 0;
    let lateOutCount = 0;
    let lateOutMins = 0;
    let earlyOutCount = 0;
    let earlyOutMins = 0;
    let leaveOrAbsent = 0;
    const graceLate = lockQ.data?.grace_late_minutes ?? 10;
    const graceEarly = lockQ.data?.grace_early_minutes ?? 10;

    for (const r of attRows) {
      if (r.status === "present" || r.status === "half_day") present++;
      if (r.status === "on_leave" || r.status === "absent") leaveOrAbsent++;

      const win = getOfficeWindowForDate(r.attendance_date, lockQ.data);
      const startM = hhmmToMinutes(win.start);
      const endM = hhmmToMinutes(win.end);
      const inM = toIstMinutes(r.punch_in_at);
      const outM = toIstMinutes(r.punch_out_at);

      if (inM !== null && inM > startM + graceLate) {
        late++;
        lateInMins += inM - startM;
      } else if (r.is_late) {
        late++;
      }

      if (outM !== null) {
        if (outM > endM) {
          lateOutCount++;
          lateOutMins += outM - endM;
        } else if (outM < endM - graceEarly) {
          earlyOutCount++;
          earlyOutMins += endM - outM;
        }
      }
    }
    return { present, late, lateInMins, lateOutCount, lateOutMins, earlyOutCount, earlyOutMins, leaveOrAbsent };
  }, [attRows, lockQ.data]);

  const payrollRows = useMemo(() => {
    const map = new Map<
      string,
      {
        user_id: string;
        name: string;
        present: number;
        half_day: number;
        on_leave: number;
        absent: number;
        late: number;
        approved_ta: number;
      }
    >();
    for (const u of usersList) {
      map.set(u.id, {
        user_id: u.id,
        name: u.name,
        present: 0,
        half_day: 0,
        on_leave: 0,
        absent: 0,
        late: 0,
        approved_ta: 0,
      });
    }
    for (const r of attendanceQ.data?.items ?? []) {
      const entry = map.get(r.user_id) ?? {
        user_id: r.user_id,
        name: r.user_name || "Employee",
        present: 0,
        half_day: 0,
        on_leave: 0,
        absent: 0,
        late: 0,
        approved_ta: 0,
      };
      if (r.status === "present") entry.present++;
      else if (r.status === "half_day") entry.half_day++;
      else if (r.status === "on_leave") entry.on_leave++;
      else if (r.status === "absent") entry.absent++;
      if (r.is_late) entry.late++;
      map.set(r.user_id, entry);
    }
    for (const e of taExpensesQ.data ?? []) {
      if (e.status !== "approved") continue;
      const entry = map.get(e.user_id);
      if (entry) entry.approved_ta += Number(e.total_amount || 0);
    }
    return Array.from(map.values()).filter(
      (x) => x.present + x.half_day + x.on_leave + x.absent + x.approved_ta > 0
    );
  }, [usersList, attendanceQ.data, taExpensesQ.data]);

  const handleMonthChange = (m: string) => {
    setMonth(m);
    if (m && m.length === 7) {
      const [y, mo] = m.split("-").map(Number);
      const last = new Date(y, mo, 0).getDate();
      setFromDate(`${m}-01`);
      setToDate(`${m}-${String(last).padStart(2, "0")}`);
      setSingleDate("");
    }
  };

  const handleSingleDateChange = (d: string) => {
    setSingleDate(d);
    if (d) {
      setFromDate(d);
      setToDate(d);
    }
  };

  const createTaMut = useMutation({
    mutationFn: () =>
      api("/ta-expenses", {
        method: "POST",
        body: JSON.stringify({
          claim_date: taDate,
          travel_mode: taMode,
          from_place: taFrom || null,
          to_place: taTo || null,
          distance_km: Number(taKm || 0),
          ta_amount: Number(taAmt || 0),
          da_amount: Number(daAmt || 0),
          other_amount: Number(otherAmt || 0),
          remarks: taRemarks || null,
        }),
      }),
    onSuccess: () => {
      toast({ title: "TA / Expense claim submitted", tone: "success" });
      setTaFrom("");
      setTaTo("");
      setTaKm("0");
      setTaAmt("0");
      setDaAmt("0");
      setOtherAmt("0");
      setTaRemarks("");
      qc.invalidateQueries({ queryKey: ["hrm-ta-expenses"] });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Could not submit claim", tone: "error" }),
  });

  const taActionMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "reject" }) =>
      api(`/ta-expenses/${id}/${action}`, { method: "POST" }),
    onSuccess: (_, v) => {
      toast({ title: `TA claim ${v.action}d`, tone: "success" });
      qc.invalidateQueries({ queryKey: ["hrm-ta-expenses"] });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Action failed", tone: "error" }),
  });

  const saveLockMut = useMutation({
    mutationFn: () =>
      api("/attendance/lock-settings", {
        method: "PUT",
        body: JSON.stringify({
          attendance_lock_enabled: lockEnabledDraft,
          attendance_lock_time: lockTimeDraft,
          office_start_time: officeStartDraft,
          office_end_time: officeEndDraft,
          saturday_end_time: satEndDraft,
          grace_late_minutes: graceLateDraft,
          grace_early_minutes: graceEarlyDraft,
          weekly_off_day: weeklyOffDraft,
        }),
      }),
    onSuccess: () => {
      toast({ title: "Office timings & lock policy updated", tone: "success" });
      setShowLockEditor(false);
      qc.invalidateQueries({ queryKey: ["hrm-lock-settings"] });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Failed to update policy", tone: "error" }),
  });

  const leaveActionMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "reject" }) =>
      api(`/leave-requests/${id}/${action}`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: (_, v) => {
      toast({ title: `Leave request ${v.action}d`, tone: "success" });
      qc.invalidateQueries({ queryKey: ["hrm-leaves-list"] });
    },
    onError: (e) => toast({ title: "Action failed", description: e instanceof Error ? e.message : "Action failed", tone: "error" }),
  });

  const updateImeiMut = useMutation({
    mutationFn: ({ id, imei, enabled }: { id: string; imei: string | null; enabled: boolean }) =>
      api(`/users/${id}/device-imei`, {
        method: "POST",
        body: JSON.stringify({ registered_device_imei: imei, device_lock_enabled: enabled }),
      }),
    onSuccess: () => {
      toast({ title: "Device IMEI lock updated", tone: "success" });
      setEditingImeiId(null);
      setImeiDraft("");
      qc.invalidateQueries({ queryKey: ["hrm-device-locks"] });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Failed to update device IMEI", tone: "error" }),
  });

  const resetImeiMut = useMutation({
    mutationFn: (id: string) => api(`/users/${id}/reset-device-imei`, { method: "POST" }),
    onSuccess: () => {
      toast({ title: "Device IMEI cleared — next login will auto-capture new device", tone: "success" });
      qc.invalidateQueries({ queryKey: ["hrm-device-locks"] });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Failed to reset IMEI", tone: "error" }),
  });

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">HRM Portal</h1>
            <p className="text-sm text-slate-500">
              Complete HRM Suite: Office Timings, GPS &amp; IMEI Attendance, Leave, TA/Expenses, Payroll &amp; Device Lock
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/attendance">
              <Button size="sm" variant="secondary">My Attendance (Punch In/Out)</Button>
            </Link>
            <Link href="/admin/users?tab=hierarchy">
              <Button size="sm" variant="secondary">Org Hierarchy</Button>
            </Link>
            <Link href="/admin/users?tab=users">
              <Button size="sm" variant="primary">+ Manage Staff</Button>
            </Link>
          </div>
        </div>

        {/* Live HR Overview Strip */}
        <div className="grid gap-2.5 sm:grid-cols-5">
          <button
            type="button"
            onClick={() => setActiveTab("employees")}
            className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm hover:border-blue-300"
          >
            <div className="text-[11px] font-semibold uppercase text-slate-500">Total Staff</div>
            <div className="mt-0.5 text-lg font-bold text-slate-900">{usersList.length}</div>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("attendance")}
            className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm hover:border-blue-300"
          >
            <div className="text-[11px] font-semibold uppercase text-slate-500">Office Hours</div>
            <div className="mt-0.5 text-lg font-bold text-blue-600">
              {lockQ.data?.office_start_time ?? "10:30"}–{lockQ.data?.office_end_time ?? "19:00"}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("attendance")}
            className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm hover:border-blue-300"
          >
            <div className="text-[11px] font-semibold uppercase text-slate-500">Present (Range)</div>
            <div className="mt-0.5 text-lg font-bold text-emerald-600">{kpis.present}</div>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("leave")}
            className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm hover:border-blue-300"
          >
            <div className="text-[11px] font-semibold uppercase text-slate-500">Pending Leaves</div>
            <div className="mt-0.5 text-lg font-bold text-amber-600">
              {(leavesQ.data?.items ?? []).filter((l) => l.status === "pending").length}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ta_expenses")}
            className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm hover:border-blue-300"
          >
            <div className="text-[11px] font-semibold uppercase text-slate-500">TA / Expenses</div>
            <div className="mt-0.5 text-lg font-bold text-slate-900">Manage Claims →</div>
          </button>
        </div>
      {/* Top Horizontal Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {TABS.map((t) => {
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
                active
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB: ATTENDANCE */}
      {activeTab === "attendance" && (
        <div className="space-y-4">
          {/* Policy Bar */}
          <Card className="p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span>
                  Weekly off: <strong className="uppercase text-slate-900">{lockQ.data?.weekly_off_day ?? "Sun"}</strong>
                </span>
                <span>·</span>
                <span>
                  Office Time:{" "}
                  <strong className="text-slate-900">
                    {lockQ.data?.office_start_time ?? "10:30"}–{lockQ.data?.office_end_time ?? "19:00"}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Sat hours:{" "}
                  <strong className="text-slate-900">
                    {lockQ.data?.office_start_time ?? "10:30"}–{lockQ.data?.saturday_end_time ?? "17:00"}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Lock: <strong className="text-slate-900">{lockQ.data?.attendance_lock_time ?? "10:30"} IST</strong>{" "}
                  (Now: {lockQ.data?.current_local_time ?? "—"} ·{" "}
                  {lockQ.data?.is_currently_locked ? "Locked" : "Open"})
                </span>
                <span>·</span>
                <span>Location &amp; IMEI <strong className="text-slate-900">required</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setShowLockEditor((s) => !s)}>
                  Customize office timings
                </Button>
                <Button size="sm" variant={showAdminUnlock ? "primary" : "ghost"} onClick={() => setShowAdminUnlock((s) => !s)}>
                  Admin Unlock
                </Button>
              </div>
            </div>

            {showAdminUnlock && (
              <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500">Employee</label>
                  <select
                    value={unlockUserId}
                    onChange={(e) => setUnlockUserId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                  >
                    <option value="">Select Employee...</option>
                    {(usersQ.data?.items ?? []).map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500">Date</label>
                  <input
                    type="date"
                    value={unlockDate}
                    onChange={(e) => setUnlockDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500">Remarks</label>
                  <input
                    value={unlockRemarks}
                    onChange={(e) => setUnlockRemarks(e.target.value)}
                    placeholder="Reason for unlock"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <Button
                    size="sm"
                    disabled={!unlockUserId || unlockAttendanceMutation.isPending}
                    onClick={() => unlockAttendanceMutation.mutate()}
                  >
                    {unlockAttendanceMutation.isPending ? "Unlocking..." : "Unlock Attendance"}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setShowAdminUnlock(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {showLockEditor && (
              <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-4 lg:grid-cols-8">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500">Office Start</label>
                  <input type="time" value={officeStartDraft} onChange={(e) => setOfficeStartDraft(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500">Office End</label>
                  <input type="time" value={officeEndDraft} onChange={(e) => setOfficeEndDraft(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500">Sat End</label>
                  <input type="time" value={satEndDraft} onChange={(e) => setSatEndDraft(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500">Grace Late (m)</label>
                  <input type="number" value={graceLateDraft} onChange={(e) => setGraceLateDraft(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500">Grace Early (m)</label>
                  <input type="number" value={graceEarlyDraft} onChange={(e) => setGraceEarlyDraft(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500">Lock Time</label>
                  <input type="time" value={lockTimeDraft} onChange={(e) => setLockTimeDraft(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
                </div>
                <label className="flex items-center gap-1.5 text-xs text-slate-700 pt-5">
                  <input type="checkbox" checked={lockEnabledDraft} onChange={(e) => setLockEnabledDraft(e.target.checked)} />
                  Enforce Lock
                </label>
                <div className="pt-4">
                  <Button size="sm" onClick={() => saveLockMut.mutate()} disabled={saveLockMut.isPending}>
                    {saveLockMut.isPending ? "Saving…" : "Save Policy"}
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* Filter Bar */}
          <Card className="p-4 space-y-3">
            <div className="grid gap-3 md:grid-cols-12">
              <div className="md:col-span-6 space-y-1.5">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Search &amp; Select Employee
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    placeholder="Search employee by name / email"
                    className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-sm"
                  />
                </div>
                <select
                  value={selectedEmpId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                >
                  <option value="">All employees ({filteredUsers.length})</option>
                  {filteredUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role || "staff"})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">Month</label>
                <input
                  type="month"
                  value={month}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">From Date</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">Single Date</label>
                <input
                  type="date"
                  value={singleDate}
                  onChange={(e) => handleSingleDateChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">To Date</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="w-48">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">Status</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                >
                  <option value="">All statuses</option>
                  <option value="present">Present</option>
                  <option value="half_day">Half Day</option>
                  <option value="on_leave">On Leave</option>
                  <option value="absent">Absent</option>
                </select>
              </div>
              <div className="pt-4 flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => attendanceQ.refetch()}>
                  Load data
                </Button>
                <span className="text-xs text-slate-500">
                  Range: {fromDate} – {toDate} · Showing {attRows.length} records
                </span>
              </div>
            </div>
          </Card>

          {/* 4 KPI Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Office Hours</div>
              <div className="mt-1 text-lg font-bold text-slate-900">
                Office Time · {lockQ.data?.office_start_time ?? "10:30"}–{lockQ.data?.office_end_time ?? "19:00"}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Grace late {lockQ.data?.grace_late_minutes ?? 10}m · early {lockQ.data?.grace_early_minutes ?? 10}m · Sat{" "}
                {lockQ.data?.office_start_time ?? "10:30"}–{lockQ.data?.saturday_end_time ?? "17:00"}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Late In</div>
              <div className="mt-1 text-2xl font-bold text-amber-600">{kpis.late}</div>
              <div className="mt-1 text-xs text-slate-500">
                {fmtMinDuration(kpis.lateInMins)} total · after office start + grace
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Late Out</div>
              <div className="mt-1 text-2xl font-bold text-blue-600">{kpis.lateOutCount}</div>
              <div className="mt-1 text-xs text-slate-500">
                {fmtMinDuration(kpis.lateOutMins)} total · past office end
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Early Out</div>
              <div className="mt-1 text-2xl font-bold text-rose-600">{kpis.earlyOutCount}</div>
              <div className="mt-1 text-xs text-slate-500">
                {fmtMinDuration(kpis.earlyOutMins)} total · before office end - grace
              </div>
            </Card>
          </div>

          {/* Detailed Attendance Table */}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Employee</th>
                    <th className="px-3 py-2.5">Office Hrs</th>
                    <th className="px-3 py-2.5">In</th>
                    <th className="px-3 py-2.5">Out</th>
                    <th className="px-3 py-2.5">In Location</th>
                    <th className="px-3 py-2.5">Out Location</th>
                    <th className="px-3 py-2.5">Device IMEI</th>
                    <th className="px-3 py-2.5">Late In</th>
                    <th className="px-3 py-2.5">Late Out</th>
                    <th className="px-3 py-2.5">Early Out</th>
                    <th className="px-3 py-2.5">Hours</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attRows.map((r) => {
                    const imei = r.punch_in_device_imei || r.punch_out_device_imei;
                    const win = getOfficeWindowForDate(r.attendance_date, lockQ.data);
                    const startM = hhmmToMinutes(win.start);
                    const endM = hhmmToMinutes(win.end);
                    const graceLate = lockQ.data?.grace_late_minutes ?? 10;
                    const graceEarly = lockQ.data?.grace_early_minutes ?? 10;
                    const inM = toIstMinutes(r.punch_in_at);
                    const outM = toIstMinutes(r.punch_out_at);
                    const lateInMin = inM !== null && inM > startM + graceLate ? inM - startM : 0;
                    const lateOutMin = outM !== null && outM > endM ? outM - endM : 0;
                    const earlyOutMin = outM !== null && outM < endM - graceEarly ? endM - outM : 0;

                    return (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">{r.attendance_date}</td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{r.user_name || "Employee"}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {win.start}–{win.end}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">{fmtTime(r.punch_in_at)}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">{fmtTime(r.punch_out_at)}</td>
                        <td className="px-3 py-2.5">
                          <LocationAddressLink lat={r.punch_in_latitude} lng={r.punch_in_longitude} />
                        </td>
                        <td className="px-3 py-2.5">
                          <LocationAddressLink lat={r.punch_out_latitude} lng={r.punch_out_longitude} />
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-700">
                          {imei ? (
                            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5">
                              <Smartphone className="h-3 w-3 text-slate-500" />
                              {imei}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-amber-700 whitespace-nowrap">
                          {lateInMin > 0 ? fmtMinDuration(lateInMin) : "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-blue-700 whitespace-nowrap">
                          {lateOutMin > 0 ? fmtMinDuration(lateOutMin) : "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-rose-700 whitespace-nowrap">
                          {earlyOutMin > 0 ? fmtMinDuration(earlyOutMin) : "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-700">
                          {r.total_hours != null ? `${Number(r.total_hours).toFixed(1)}h` : "—"}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                r.status === "present"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : r.status === "half_day"
                                  ? "bg-amber-100 text-amber-700"
                                  : r.status === "on_leave"
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-rose-100 text-rose-700"
                              }`}
                            >
                              {r.status.replace("_", " ")}
                            </span>
                            {(r.is_late || lateInMin > 0) && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                Late
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {attRows.length === 0 && (
                    <tr>
                      <td colSpan={13} className="px-4 py-8 text-center text-slate-500">
                        No attendance records found for {fromDate} – {toDate}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB: EMPLOYEES */}
      {activeTab === "employees" && (
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">Employee Directory ({usersList.length})</h2>
            </div>
            <Link href="/admin/users?tab=users">
              <Button size="sm">Open Full User &amp; Hierarchy Manager</Button>
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">Phone</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersList.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium text-slate-900">{u.name}</td>
                    <td className="px-3 py-2.5 text-slate-600">{u.email}</td>
                    <td className="px-3 py-2.5 text-slate-600">{u.phone || "—"}</td>
                    <td className="px-3 py-2.5 capitalize text-slate-700">{(u.role || "staff").replace("_", " ")}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          u.is_active !== false ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {u.is_active !== false ? "Active" : "Inactive"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB: LEAVE */}
      {activeTab === "leave" && (
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">Leave Requests &amp; Approvals</h2>
            </div>
            <Link href="/leave-requests">
              <Button size="sm" variant="secondary">Apply for Leave</Button>
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Dates</th>
                  <th className="px-3 py-2">Reason</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(leavesQ.data?.items ?? []).map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium text-slate-900">{l.user_name || "Employee"}</td>
                    <td className="px-3 py-2.5 capitalize text-slate-700">{l.leave_type || "Leave"}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">
                      {l.start_date} → {l.end_date}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{l.reason || "—"}</td>
                    <td className="px-3 py-2.5 capitalize font-semibold">{l.status}</td>
                    <td className="px-3 py-2.5">
                      {l.status === "pending" ? (
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => leaveActionMut.mutate({ id: l.id, action: "approve" })}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => leaveActionMut.mutate({ id: l.id, action: "reject" })}
                          >
                            <XCircle className="h-3.5 w-3.5 text-rose-600" />
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                {(leavesQ.data?.items ?? []).length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                      No leave requests found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB: TA / EXPENSES */}
      {activeTab === "ta_expenses" && (
        <div className="space-y-4">
          <Card className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <ReceiptIndianRupee className="h-5 w-5 text-blue-600" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">Submit TA / DA &amp; Travel Expense Claim</h2>
                <p className="text-xs text-slate-500">Daily Allowance (DA), Travel Allowance (TA), and outstation expenses.</p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-8">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-500">Date</label>
                <input type="date" value={taDate} onChange={(e) => setTaDate(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-500">Mode</label>
                <select value={taMode} onChange={(e) => setTaMode(e.target.value)} className="mt-1 w-full rounded border bg-white px-2 py-1.5 text-xs">
                  <option value="bike">Bike</option>
                  <option value="car">Car</option>
                  <option value="bus_train">Bus / Train</option>
                  <option value="local">Local / Auto</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-500">From</label>
                <input value={taFrom} onChange={(e) => setTaFrom(e.target.value)} placeholder="Origin" className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-500">To</label>
                <input value={taTo} onChange={(e) => setTaTo(e.target.value)} placeholder="Destination" className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-500">Dist (km)</label>
                <input type="number" value={taKm} onChange={(e) => setTaKm(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-500">TA (Rs.)</label>
                <input type="number" value={taAmt} onChange={(e) => setTaAmt(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-500">DA (Rs.)</label>
                <input type="number" value={daAmt} onChange={(e) => setDaAmt(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-500">Other (Rs.)</label>
                <input type="number" value={otherAmt} onChange={(e) => setOtherAmt(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <input
                value={taRemarks}
                onChange={(e) => setTaRemarks(e.target.value)}
                placeholder="Remarks / field work details"
                className="min-w-[240px] flex-1 rounded border px-3 py-1.5 text-xs"
              />
              <Button size="sm" onClick={() => createTaMut.mutate()} disabled={createTaMut.isPending}>
                {createTaMut.isPending ? "Submitting…" : "Submit TA Claim"}
              </Button>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">TA / Expense Claims ({(taExpensesQ.data ?? []).length})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2">Route &amp; Mode</th>
                    <th className="px-3 py-2">Km</th>
                    <th className="px-3 py-2">TA</th>
                    <th className="px-3 py-2">DA</th>
                    <th className="px-3 py-2">Other</th>
                    <th className="px-3 py-2">Total (Rs.)</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(taExpensesQ.data ?? []).map((x) => (
                    <tr key={x.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-mono text-slate-700">{x.claim_date}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{x.user_name || "Employee"}</td>
                      <td className="px-3 py-2.5 text-slate-600">
                        <span className="uppercase font-semibold text-[10px] rounded bg-slate-100 px-1.5 py-0.5 mr-1.5">{x.travel_mode}</span>
                        {x.from_place || "—"} → {x.to_place || "—"}
                      </td>
                      <td className="px-3 py-2.5 font-mono">{Number(x.distance_km).toFixed(1)}</td>
                      <td className="px-3 py-2.5 font-mono">Rs. {Number(x.ta_amount).toFixed(0)}</td>
                      <td className="px-3 py-2.5 font-mono">Rs. {Number(x.da_amount).toFixed(0)}</td>
                      <td className="px-3 py-2.5 font-mono">Rs. {Number(x.other_amount).toFixed(0)}</td>
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-900">Rs. {Number(x.total_amount).toFixed(2)}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                            x.status === "approved"
                              ? "bg-emerald-100 text-emerald-700"
                              : x.status === "rejected"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {x.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {x.status === "pending" ? (
                          <div className="flex gap-1.5">
                            <Button size="sm" variant="secondary" onClick={() => taActionMut.mutate({ id: x.id, action: "approve" })}>
                              Approve
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => taActionMut.mutate({ id: x.id, action: "reject" })}>
                              Reject
                            </Button>
                          </div>
                        ) : (
                          <span className="text-slate-400">{x.reviewed_by_name ? `By ${x.reviewed_by_name}` : "—"}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {(taExpensesQ.data ?? []).length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-4 py-6 text-center text-slate-500">
                        No TA / expense claims for {fromDate} – {toDate}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB: PAYROLL SUMMARY */}
      {activeTab === "payroll" && (
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-blue-600" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">Monthly Attendance &amp; TA Payout Summary</h2>
                <p className="text-xs text-slate-500">Range: {fromDate} to {toDate}</p>
              </div>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const headers = ["Employee", "Present", "Half Day", "On Leave", "Absent", "Late", "Approved TA/DA (Rs.)"];
                const rows = payrollRows.map((r) => [
                  r.name,
                  r.present,
                  r.half_day,
                  r.on_leave,
                  r.absent,
                  r.late,
                  r.approved_ta.toFixed(2),
                ]);
                const csv = [headers, ...rows].map((row) => row.join(",")).join("\n");
                const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `HR-Payroll-TA-${fromDate}-${toDate}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-3 py-2">Present</th>
                  <th className="px-3 py-2">Half Day</th>
                  <th className="px-3 py-2">On Leave</th>
                  <th className="px-3 py-2">Absent</th>
                  <th className="px-3 py-2">Late</th>
                  <th className="px-3 py-2">Approved TA/DA (Rs.)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payrollRows.map((r) => (
                  <tr key={r.user_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium text-slate-900">{r.name}</td>
                    <td className="px-3 py-2.5 font-mono text-emerald-700">{r.present}</td>
                    <td className="px-3 py-2.5 font-mono text-amber-700">{r.half_day}</td>
                    <td className="px-3 py-2.5 font-mono text-blue-700">{r.on_leave}</td>
                    <td className="px-3 py-2.5 font-mono text-rose-700">{r.absent}</td>
                    <td className="px-3 py-2.5 font-mono">{r.late}</td>
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-900">Rs. {r.approved_ta.toFixed(2)}</td>
                  </tr>
                ))}
                {payrollRows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                      No attendance or TA data for {fromDate} – {toDate}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB: HOLIDAYS */}
      {activeTab === "holidays" && (
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <Clock className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">Company Holidays</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Holiday</th>
                  <th className="px-3 py-2">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(holidaysQ.data?.items ?? []).map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono text-slate-700">{h.holiday_date}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{h.name}</td>
                    <td className="px-3 py-2.5 text-slate-600">{h.description || "—"}</td>
                  </tr>
                ))}
                {(holidaysQ.data?.items ?? []).length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-slate-500">
                      No holidays configured. Weekly off: Sunday.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB: DEVICE IMEI */}
      {activeTab === "device_imei" && (
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-blue-600" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">Device IMEI Lock (Anti-Proxy Attendance &amp; Visit)</h2>
                <p className="text-xs text-slate-500">
                  Auto-captures each employee&apos;s device IMEI/ID on first login &amp; enforces it on every punch-in and visit.
                </p>
              </div>
            </div>
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Registered Device IMEI</th>
                  <th className="px-3 py-2">Lock Status</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(deviceLocksQ.data ?? []).map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">{row.name}</div>
                      <div className="text-[11px] text-slate-500">{row.email}</div>
                    </td>
                    <td className="px-3 py-2.5 capitalize text-slate-700">{(row.role || "staff").replace("_", " ")}</td>
                    <td className="px-3 py-2.5 font-mono">
                      {editingImeiId === row.id ? (
                        <input
                          value={imeiDraft}
                          onChange={(e) => setImeiDraft(e.target.value)}
                          placeholder="Enter IMEI / Device ID"
                          className="w-52 rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                      ) : row.registered_device_imei ? (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-800">
                          {row.registered_device_imei}
                        </span>
                      ) : (
                        <span className="text-slate-400">Auto-capture on next login</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateImeiMut.mutate({
                            id: row.id,
                            imei: row.registered_device_imei,
                            enabled: !row.device_lock_enabled,
                          })
                        }
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          row.device_lock_enabled ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {row.device_lock_enabled ? "Locked" : "Unlocked"}
                      </button>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {editingImeiId === row.id ? (
                          <>
                            <Button
                              size="sm"
                              onClick={() =>
                                updateImeiMut.mutate({
                                  id: row.id,
                                  imei: imeiDraft.trim() || null,
                                  enabled: true,
                                })
                              }
                            >
                              Save
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditingImeiId(null)}>
                              Cancel
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setEditingImeiId(row.id);
                                setImeiDraft(row.registered_device_imei || "");
                              }}
                            >
                              Set IMEI
                            </Button>
                            {row.registered_device_imei && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => resetImeiMut.mutate(row.id)}
                                disabled={resetImeiMut.isPending}
                              >
                                Reset
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB: REMINDERS */}
      {activeTab === "reminders" && (
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BellRing className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">HR &amp; Staff Reminders</h2>
            </div>
            <Link href="/reminders">
              <Button size="sm">Open Full Reminders Manager</Button>
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Title</th>
                  <th className="px-3 py-2">Scheduled</th>
                  <th className="px-3 py-2">Priority</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(remindersQ.data?.items ?? []).map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium text-slate-900">{r.title}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-600">{r.remind_at || r.due_at || "—"}</td>
                    <td className="px-3 py-2.5 capitalize text-slate-700">{r.priority || "normal"}</td>
                    <td className="px-3 py-2.5 capitalize text-slate-700">
                      {r.is_completed ? "Completed" : r.status || "Pending"}
                    </td>
                  </tr>
                ))}
                {(remindersQ.data?.items ?? []).length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                      No reminders found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {/* TAB: HR SETTINGS */}
      {activeTab === "hr_settings" && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-blue-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Office Timings, Grace Periods &amp; Attendance Lock Policy</h2>
              <p className="text-xs text-slate-500">
                Configure company-wide office hours, Saturday half-day hours, weekly off, and automatic attendance lock cutoff.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Office Start Time</label>
              <input
                type="time"
                value={officeStartDraft}
                onChange={(e) => setOfficeStartDraft(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Office End Time (Mon–Fri)</label>
              <input
                type="time"
                value={officeEndDraft}
                onChange={(e) => setOfficeEndDraft(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Saturday End Time</label>
              <input
                type="time"
                value={satEndDraft}
                onChange={(e) => setSatEndDraft(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Weekly Off Day</label>
              <select
                value={weeklyOffDraft}
                onChange={(e) => setWeeklyOffDraft(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="sun">Sunday</option>
                <option value="sat">Saturday</option>
                <option value="mon">Monday</option>
                <option value="fri">Friday</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Grace Late (minutes)</label>
              <input
                type="number"
                min={0}
                max={120}
                value={graceLateDraft}
                onChange={(e) => setGraceLateDraft(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Grace Early Out (minutes)</label>
              <input
                type="number"
                min={0}
                max={120}
                value={graceEarlyDraft}
                onChange={(e) => setGraceEarlyDraft(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Attendance Lock Time (IST)</label>
              <input
                type="time"
                value={lockTimeDraft}
                onChange={(e) => setLockTimeDraft(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 pt-6">
              <input
                type="checkbox"
                checked={lockEnabledDraft}
                onChange={(e) => setLockEnabledDraft(e.target.checked)}
              />
              Enforce attendance lock after cutoff
            </label>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <Button onClick={() => saveLockMut.mutate()} disabled={saveLockMut.isPending}>
              {saveLockMut.isPending ? "Saving Policy…" : "Save Office Timings & Lock Policy"}
            </Button>
            <span className="text-xs text-slate-500">
              Current IST: {lockQ.data?.current_local_time ?? "—"} · Lock status:{" "}
              {lockQ.data?.is_currently_locked ? "Locked" : "Open"}
            </span>
          </div>
        </Card>
      )}
      </div>
    </AppShell>
  );
}
