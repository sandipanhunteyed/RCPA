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
              {String(location.clinic_name ?? location.location_type ?? "Practice location")}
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
