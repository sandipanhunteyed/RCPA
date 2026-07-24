"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfiguredField } from "@/components/retailer-visits/ConfiguredField";
import { ObservationRowShell } from "@/components/retailer-visits/ObservationRowShell";
import { useChildRowMutations } from "@/components/retailer-visits/useChildRowMutations";
import { doctorReferenceRowApi } from "@/lib/retailerVisitApi";
import { useDoctorPracticeLocations, useDoctors } from "@/lib/visitMasterOptions";
import { effectiveFields, splitFieldValues } from "@/lib/visitTemplateConfig";
import type { RetailerVisitDetail, RetailerVisitDoctorReference } from "@/types/retailerVisit";
import type { VisitTemplateSection } from "@/types/visitTemplate";

const IDENTITY_KEYS = ["doctor_id", "practice_location_id"];

function rowValues(row: RetailerVisitDoctorReference): Record<string, unknown> {
  return { relationship_type: row.relationship_type, retailer_feedback: row.retailer_feedback, remarks: row.remarks, ...row.custom_values };
}

function DoctorReferenceRow({
  row,
  doctorName,
  locationName,
  fields,
  readOnly,
  update,
  remove,
}: {
  row: RetailerVisitDoctorReference;
  doctorName: string;
  locationName: string | null;
  fields: ReturnType<typeof effectiveFields>;
  readOnly: boolean;
  update: ReturnType<typeof useChildRowMutations<RetailerVisitDoctorReference>>["update"];
  remove: ReturnType<typeof useChildRowMutations<RetailerVisitDoctorReference>>["remove"];
}) {
  const [draft, setDraft] = useState<Record<string, unknown>>(() => rowValues(row));
  useEffect(() => setDraft(rowValues(row)), [row.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(draft) !== JSON.stringify(rowValues(row));
  const saving = update.isPending && update.variables?.rowId === row.id;
  const deleting = remove.isPending && remove.variables === row.id;

  function handleSave() {
    const { typed, custom } = splitFieldValues("doctor_references", draft);
    update.mutate({ rowId: row.id, payload: { ...typed, custom_values: custom } });
  }

  return (
    <ObservationRowShell title={doctorName} subtitle={locationName ?? undefined} dirty={dirty} saving={saving} deleting={deleting} readOnly={readOnly} onSave={handleSave} onDelete={() => remove.mutate(row.id)}>
      {fields.map((field) => (
        <ConfiguredField key={field.id} field={field} value={draft[field.field_key]} onChange={(value) => setDraft((prev) => ({ ...prev, [field.field_key]: value }))} disabled={readOnly} />
      ))}
    </ObservationRowShell>
  );
}

export function DoctorReferenceSection({ visit, section, readOnly }: { visit: RetailerVisitDetail; section: VisitTemplateSection | undefined; readOnly: boolean }) {
  const { create, update, remove } = useChildRowMutations<RetailerVisitDoctorReference>(visit.id, doctorReferenceRowApi);
  const fields = useMemo(() => effectiveFields(section).filter((field) => !IDENTITY_KEYS.includes(field.field_key)), [section]);
  const doctors = useDoctors();
  const [newDoctorId, setNewDoctorId] = useState("");
  const [newLocationId, setNewLocationId] = useState("");
  const newDoctorLocations = useDoctorPracticeLocations(newDoctorId || undefined);

  useEffect(() => {
    setNewLocationId(""); // reset practice location whenever the doctor changes
  }, [newDoctorId]);

  const doctorName = (doctorId: string) => doctors.data?.find((doctor) => doctor.id === doctorId)?.name ?? "Doctor";

  function handleAdd() {
    if (!newDoctorId) return;
    create.mutate({ doctor_id: newDoctorId, practice_location_id: newLocationId || undefined });
    setNewDoctorId("");
    setNewLocationId("");
  }

  return (
    <div className="space-y-3">
      {visit.doctor_references.map((row) => (
        <DoctorReferenceRow
          key={row.id}
          row={row}
          doctorName={doctorName(row.doctor_id)}
          locationName={row.practice_location_id ? "Practice location on file" : null}
          fields={fields}
          readOnly={readOnly}
          update={update}
          remove={remove}
        />
      ))}
      {!visit.doctor_references.length && <p className="text-sm text-slate-500">No doctor references added yet.</p>}

      {!readOnly && (
        <div className="rounded-xl border border-dashed border-slate-300 p-3">
          <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">Add doctor reference</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm" htmlFor="doctor-select">
              <span className="text-xs text-slate-500">Doctor</span>
              <select id="doctor-select" value={newDoctorId} onChange={(event) => setNewDoctorId(event.target.value)}>
                <option value="">Select doctor...</option>
                {doctors.data?.map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm" htmlFor="practice-location-select">
              <span className="text-xs text-slate-500">Practice location</span>
              <select id="practice-location-select" value={newLocationId} onChange={(event) => setNewLocationId(event.target.value)} disabled={!newDoctorId}>
                <option value="">{newDoctorId ? "Select practice location..." : "Select a doctor first"}</option>
                {newDoctorLocations.data?.map((location) => (
                  <option key={location.id} value={location.id}>
                    {String(location.clinic_name ?? location.location_type ?? "Practice location")}
                  </option>
                ))}
              </select>
              {newDoctorId && !newDoctorLocations.isLoading && !newDoctorLocations.data?.length && (
                <span className="mt-1 block text-xs text-slate-400">This doctor has no practice locations on file yet. You may still add the reference without one.</span>
              )}
            </label>
          </div>
          <Button type="button" variant="secondary" className="mt-2" disabled={!newDoctorId || create.isPending} onClick={handleAdd}>
            <Plus size={15} /> Add Doctor Reference
          </Button>
        </div>
      )}
    </div>
  );
}
