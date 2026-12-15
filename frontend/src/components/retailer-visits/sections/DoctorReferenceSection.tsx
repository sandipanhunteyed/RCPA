"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfiguredField } from "@/components/retailer-visits/ConfiguredField";
import { DoctorPicker } from "@/components/retailer-visits/DoctorPicker";
import { ObservationRowShell } from "@/components/retailer-visits/ObservationRowShell";
import { formatPracticeLocationLabel, PracticeLocationPicker } from "@/components/retailer-visits/PracticeLocationPicker";
import { useChildRowMutations } from "@/components/retailer-visits/useChildRowMutations";
import { api, pageUrl } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import { doctorReferenceRowApi } from "@/lib/retailerVisitApi";
import { useDoctors } from "@/lib/visitMasterOptions";
import { useQuery } from "@tanstack/react-query";
import type { MasterRecord, Page } from "@/types/master";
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
  defaultExpanded,
}: {
  row: RetailerVisitDoctorReference;
  doctorName: string;
  locationName: string | null;
  fields: ReturnType<typeof effectiveFields>;
  readOnly: boolean;
  update: ReturnType<typeof useChildRowMutations<RetailerVisitDoctorReference>>["update"];
  remove: ReturnType<typeof useChildRowMutations<RetailerVisitDoctorReference>>["remove"];
  defaultExpanded: boolean;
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
    <ObservationRowShell title={doctorName} subtitle={locationName ?? undefined} dirty={dirty} saving={saving} deleting={deleting} readOnly={readOnly} onSave={handleSave} onDelete={() => remove.mutate(row.id)} defaultExpanded={defaultExpanded}>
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
  const allLocations = useQuery({
    queryKey: ["doctor-practice-locations-lookup"],
    queryFn: async () => normalizeApiList<MasterRecord>(await api<Page<MasterRecord>>(pageUrl("/doctor-practice-locations", { size: 200 }))),
  });
  const locationLabel = (locationId: string | null) => {
    if (!locationId) return null;
    const found = (allLocations.data ?? []).find((l) => l.id === locationId);
    return found ? formatPracticeLocationLabel(found) : "Practice location on file";
  };
  const [newDoctorId, setNewDoctorId] = useState("");
  const [newLocationId, setNewLocationId] = useState("");
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  useEffect(() => {
    setNewLocationId(""); // reset practice location whenever the doctor changes
  }, [newDoctorId]);

  const doctorName = (doctorId: string) => doctors.data?.find((doctor) => doctor.id === doctorId)?.name ?? "Doctor";

  function handleAdd() {
    if (!newDoctorId) return;
    create.mutate({ doctor_id: newDoctorId, practice_location_id: newLocationId || undefined }, { onSuccess: (newRow) => setJustAddedId(newRow.id) });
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
          locationName={locationLabel(row.practice_location_id)}
          fields={fields}
          readOnly={readOnly}
          update={update}
          remove={remove}
          defaultExpanded={row.id === justAddedId}
        />
      ))}
      {!visit.doctor_references.length && <p className="text-sm text-slate-500">No doctor references added yet.</p>}

      {!readOnly && (
        <div className="rounded-xl border border-dashed border-slate-300 p-3">
          <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">Add doctor reference</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm" htmlFor="doctor-select">
              <span className="text-xs text-slate-500">Doctor</span>
              <DoctorPicker id="doctor-select" value={newDoctorId} onChange={setNewDoctorId} />
            </label>
            <label className="block text-sm" htmlFor="practice-location-select">
              <span className="text-xs text-slate-500">Practice location</span>
              <PracticeLocationPicker id="practice-location-select" doctorId={newDoctorId} value={newLocationId} onChange={setNewLocationId} />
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
