"use client";

import { useState } from "react";
import { MapPinPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { MasterRequestCreateDialog, type MasterRequestDialogConfig } from "@/components/master-requests/MasterRequestCreateDialog";
import { MyRequestsList } from "@/components/master-requests/MyRequestsList";
import { EmptyStateNotice } from "@/components/shared/EmptyStateNotice";
import { useMyMasterRequests } from "@/lib/masterRequestPending";
import { useDoctorPracticeLocations } from "@/lib/visitMasterOptions";

const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function formatPracticeTimings(schedules: unknown): string {
  if (!Array.isArray(schedules) || schedules.length === 0) return "";
  const groups = new Map<string, number[]>();
  for (const raw of schedules) {
    if (!raw || typeof raw !== "object") continue;
    const s = raw as { day_of_week?: number; start_time?: string; end_time?: string; is_active?: boolean };
    if (s.is_active === false) continue;
    const st = String(s.start_time ?? "").slice(0, 5);
    const et = String(s.end_time ?? "").slice(0, 5);
    if (!st || !et) continue;
    const slot = `${st}-${et}`;
    const list = groups.get(slot) ?? [];
    if (typeof s.day_of_week === "number") list.push(s.day_of_week);
    groups.set(slot, list);
  }
  const parts: string[] = [];
  for (const [slot, days] of groups.entries()) {
    const uniq = Array.from(new Set(days)).sort((a, b) => a - b);
    const dayStr =
      uniq.length === 7
        ? "Daily"
        : uniq.length >= 2 && uniq[uniq.length - 1] - uniq[0] === uniq.length - 1
          ? `${DAY_SHORT[uniq[0]] ?? ""}-${DAY_SHORT[uniq[uniq.length - 1]] ?? ""}`
          : uniq.map((d) => DAY_SHORT[d] ?? "").filter(Boolean).join(",");
    parts.push(dayStr ? `${dayStr} ${slot}` : slot);
  }
  return parts.join(", ");
}

export function formatPracticeLocationLabel(location: Record<string, unknown>): string {
  const base = String(location.clinic_name ?? location.location_type ?? "Practice location");
  const city = location.city ? ` — ${String(location.city)}` : "";
  const timings = formatPracticeTimings(location.schedules);
  return timings ? `${base}${city} (${timings})` : `${base}${city}`;
}

/** Doctor Reference and Prescription sections both let the user pick an existing practice
 * location for the chosen doctor, or request a new one -- shared so the logic lives once. */
export function PracticeLocationPicker({ id, doctorId, value, onChange }: { id: string; doctorId: string; value: string; onChange: (locationId: string) => void }) {
  const locations = useDoctorPracticeLocations(doctorId || undefined);
  const myRequests = useMyMasterRequests("practice_location", Boolean(doctorId));
  const [dialogConfig, setDialogConfig] = useState<MasterRequestDialogConfig | null>(null);

  // The "my requests" endpoint has no doctor_id filter, so this lists all of the requester's
  // pending practice-location requests (across doctors) -- still small and clearly labelled.
  const myRequestsForDoctor = myRequests.items;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <select id={id} className="flex-1" value={value} onChange={(event) => onChange(event.target.value)} disabled={!doctorId}>
          <option value="">{doctorId ? "Optional" : "Select a doctor first"}</option>
          {locations.data?.map((location) => (
            <option key={location.id} value={location.id}>
              {formatPracticeLocationLabel(location)}
            </option>
          ))}
        </select>
        {doctorId && (
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setDialogConfig({
                masterType: "practice_location",
                title: "Request New Practice Location",
                fixedValues: { doctor_id: doctorId },
              })
            }
          >
            <MapPinPlus size={14} /> Request New
          </Button>
        )}
      </div>
      {doctorId && !locations.isLoading && !locations.data?.length && (
        <EmptyStateNotice
          reason="This doctor has no practice locations on file yet."
          fix="Use the Request New button above to submit one for admin review -- you can still add this doctor reference without one in the meantime."
        />
      )}
      {doctorId && (
        <MyRequestsList
          items={myRequestsForDoctor}
          isFetching={myRequests.isFetching}
          onRefresh={() => myRequests.refetch()}
          onUseApproved={(_requestId, masterId, name) => {
            onChange(masterId);
            toast({ title: "Practice location selected", description: `${name} is now selected.`, tone: "success" });
          }}
        />
      )}
      <MasterRequestCreateDialog config={dialogConfig} onClose={() => setDialogConfig(null)} onSubmitted={() => myRequests.refetch()} />
    </div>
  );
}
