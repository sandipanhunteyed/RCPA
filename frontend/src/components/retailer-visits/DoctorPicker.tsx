"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { MasterRequestCreateDialog, type MasterRequestDialogConfig } from "@/components/master-requests/MasterRequestCreateDialog";
import { MyRequestsList } from "@/components/master-requests/MyRequestsList";
import { useMyMasterRequests } from "@/lib/masterRequestPending";
import { useDoctors } from "@/lib/visitMasterOptions";

/** Doctor Reference and Prescription sections both need "select an existing doctor, or request
 * a new one" -- this is the single place that logic lives so it isn't duplicated across them. */
export function DoctorPicker({ id, value, onChange, disabled }: { id: string; value: string; onChange: (doctorId: string) => void; disabled?: boolean }) {
  const doctors = useDoctors();
  const myRequests = useMyMasterRequests("doctor");
  const [dialogConfig, setDialogConfig] = useState<MasterRequestDialogConfig | null>(null);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <select id={id} className="flex-1" value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
          <option value="">Select doctor...</option>
          {doctors.data?.map((doctor) => (
            <option key={doctor.id} value={doctor.id}>
              {doctor.name}
            </option>
          ))}
        </select>
        {!disabled && (
          <Button type="button" variant="secondary" onClick={() => setDialogConfig({ masterType: "doctor", title: "Request New Doctor" })}>
            <UserPlus size={14} /> Request New
          </Button>
        )}
      </div>
      {!doctors.isLoading && !doctors.data?.length && (
        <p className="text-xs text-slate-400">No official doctors are available. Use Request New Doctor.</p>
      )}
      <MyRequestsList
        items={myRequests.items}
        isFetching={myRequests.isFetching}
        onRefresh={() => myRequests.refetch()}
        onUseApproved={(_requestId, masterId, name) => {
          onChange(masterId);
          toast({ title: "Doctor selected", description: `${name} is now selected for this reference.`, tone: "success" });
        }}
      />
      <MasterRequestCreateDialog config={dialogConfig} onClose={() => setDialogConfig(null)} onSubmitted={() => myRequests.refetch()} />
    </div>
  );
}
