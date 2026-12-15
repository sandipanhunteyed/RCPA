"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfiguredField } from "@/components/retailer-visits/ConfiguredField";
import { DoctorPicker } from "@/components/retailer-visits/DoctorPicker";
import { ObservationRowShell } from "@/components/retailer-visits/ObservationRowShell";
import { PracticeLocationPicker, formatPracticeLocationLabel } from "@/components/retailer-visits/PracticeLocationPicker";
import { useChildRowMutations } from "@/components/retailer-visits/useChildRowMutations";
import { api, pageUrl } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import { prescriptionRowApi } from "@/lib/retailerVisitApi";
import { useCompetitors, useDoctors, useProducts } from "@/lib/visitMasterOptions";
import { useQuery } from "@tanstack/react-query";
import type { MasterRecord, Page } from "@/types/master";
import { effectiveFields, splitFieldValues } from "@/lib/visitTemplateConfig";
import type { ConfidenceLevel, PeriodType, RetailerVisitDetail, RetailerVisitPrescription } from "@/types/retailerVisit";
import type { VisitTemplateSection } from "@/types/visitTemplate";

const IDENTITY_KEYS = ["doctor_id", "practice_location_id", "product_id", "competitor_product_id", "estimated_prescription_count", "period_type", "confidence_level"];
const PERIOD_TYPES: PeriodType[] = ["daily", "weekly", "monthly", "visit_estimate"];
const CONFIDENCE_LEVELS: ConfidenceLevel[] = ["exact", "high", "medium", "low"];

function rowValues(row: RetailerVisitPrescription): Record<string, unknown> {
  return { source: row.source, remarks: row.remarks, ...row.custom_values };
}

function PrescriptionRow({
  row,
  title,
  locationLabel,
  fields,
  readOnly,
  update,
  remove,
  defaultExpanded,
}: {
  row: RetailerVisitPrescription;
  title: string;
  locationLabel: string | null;
  fields: ReturnType<typeof effectiveFields>;
  readOnly: boolean;
  update: ReturnType<typeof useChildRowMutations<RetailerVisitPrescription>>["update"];
  remove: ReturnType<typeof useChildRowMutations<RetailerVisitPrescription>>["remove"];
  defaultExpanded: boolean;
}) {
  const [draft, setDraft] = useState<Record<string, unknown>>(() => rowValues(row));
  useEffect(() => setDraft(rowValues(row)), [row.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(draft) !== JSON.stringify(rowValues(row));
  const saving = update.isPending && update.variables?.rowId === row.id;
  const deleting = remove.isPending && remove.variables === row.id;

  function handleSave() {
    const { typed, custom } = splitFieldValues("prescription_observation", draft);
    update.mutate({ rowId: row.id, payload: { ...typed, custom_values: custom } });
  }

  return (
    <ObservationRowShell
      title={title}
      subtitle={`${locationLabel ? `${locationLabel} · ` : ""}${row.estimated_prescription_count} / ${row.period_type.replace("_", " ")}${row.confidence_level ? ` · ${row.confidence_level} confidence` : ""}`}
      dirty={dirty}
      saving={saving}
      deleting={deleting}
      readOnly={readOnly}
      onSave={handleSave}
      onDelete={() => remove.mutate(row.id)}
      defaultExpanded={defaultExpanded}
    >
      {fields.map((field) => (
        <ConfiguredField key={field.id} field={field} value={draft[field.field_key]} onChange={(value) => setDraft((prev) => ({ ...prev, [field.field_key]: value }))} disabled={readOnly} />
      ))}
    </ObservationRowShell>
  );
}

export function PrescriptionObservationSection({ visit, section, readOnly }: { visit: RetailerVisitDetail; section: VisitTemplateSection | undefined; readOnly: boolean }) {
  const { create, update, remove } = useChildRowMutations<RetailerVisitPrescription>(visit.id, prescriptionRowApi);
  const fields = useMemo(() => effectiveFields(section).filter((field) => !IDENTITY_KEYS.includes(field.field_key)), [section]);
  const doctors = useDoctors();
  const products = useProducts();
  const competitors = useCompetitors();
  const allLocations = useQuery({
    queryKey: ["doctor-practice-locations-lookup"],
    queryFn: async () => normalizeApiList<MasterRecord>(await api<Page<MasterRecord>>(pageUrl("/doctor-practice-locations", { size: 200 }))),
  });
  const locationLabel = (locId: string | null) => {
    if (!locId) return null;
    const found = (allLocations.data ?? []).find((l) => l.id === locId);
    return found ? formatPracticeLocationLabel(found) : null;
  };

  const [doctorId, setDoctorId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [productId, setProductId] = useState("");
  const [competitorProductId, setCompetitorProductId] = useState("");
  const [count, setCount] = useState("");
  const [period, setPeriod] = useState<PeriodType>("weekly");
  const [confidence, setConfidence] = useState<ConfidenceLevel | "">("");
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  useEffect(() => setLocationId(""), [doctorId]);

  const titleFor = (row: RetailerVisitPrescription) => {
    const doctorName = doctors.data?.find((doctor) => doctor.id === row.doctor_id)?.name ?? "Doctor";
    const productName = row.product_id ? products.data?.find((product) => product.id === row.product_id)?.name : competitors.data?.find((item) => item.id === row.competitor_product_id)?.name;
    return `${doctorName} — ${productName ?? "Product"}`;
  };

  const countValue = Number(count);
  const canAdd = Boolean(doctorId) && (Boolean(productId) || Boolean(competitorProductId)) && count !== "" && countValue >= 0;

  function handleAdd() {
    if (!canAdd) return;
    create.mutate(
      {
        doctor_id: doctorId,
        practice_location_id: locationId || undefined,
        product_id: productId || undefined,
        competitor_product_id: competitorProductId || undefined,
        estimated_prescription_count: countValue,
        period_type: period,
        confidence_level: confidence || undefined,
      },
      { onSuccess: (newRow) => setJustAddedId(newRow.id) },
    );
    setDoctorId("");
    setLocationId("");
    setProductId("");
    setCompetitorProductId("");
    setCount("");
    setPeriod("weekly");
    setConfidence("");
  }

  return (
    <div className="space-y-3">
      {visit.prescriptions.map((row) => (
        <PrescriptionRow key={row.id} row={row} title={titleFor(row)} locationLabel={locationLabel(row.practice_location_id)} fields={fields} readOnly={readOnly} update={update} remove={remove} defaultExpanded={row.id === justAddedId} />
      ))}
      {!visit.prescriptions.length && <p className="text-sm text-slate-500">No prescription observations added yet.</p>}

      {!readOnly && (
        <div className="rounded-xl border border-dashed border-slate-300 p-3">
          <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">Add prescription observation</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm" htmlFor="rx-doctor">
              <span className="text-xs text-slate-500">Doctor</span>
              <DoctorPicker id="rx-doctor" value={doctorId} onChange={setDoctorId} />
            </label>
            <label className="block text-sm" htmlFor="rx-location">
              <span className="text-xs text-slate-500">Practice location</span>
              <PracticeLocationPicker id="rx-location" doctorId={doctorId} value={locationId} onChange={setLocationId} />
            </label>
            <label className="block text-sm" htmlFor="rx-product">
              <span className="text-xs text-slate-500">Company product</span>
              <select id="rx-product" value={productId} onChange={(event) => setProductId(event.target.value)}>
                <option value="">None</option>
                {products.data?.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm" htmlFor="rx-competitor-product">
              <span className="text-xs text-slate-500">Or competitor product</span>
              <select id="rx-competitor-product" value={competitorProductId} onChange={(event) => setCompetitorProductId(event.target.value)}>
                <option value="">None</option>
                {competitors.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm" htmlFor="rx-count">
              <span className="text-xs text-slate-500">Estimated prescription count</span>
              <input id="rx-count" type="number" min={0} value={count} onChange={(event) => setCount(event.target.value)} />
            </label>
            <label className="block text-sm" htmlFor="rx-period">
              <span className="text-xs text-slate-500">Period</span>
              <select id="rx-period" value={period} onChange={(event) => setPeriod(event.target.value as PeriodType)}>
                {PERIOD_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {value.replace("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm" htmlFor="rx-confidence">
              <span className="text-xs text-slate-500">Confidence level</span>
              <select id="rx-confidence" value={confidence} onChange={(event) => setConfidence(event.target.value as ConfidenceLevel)}>
                <option value="">Not specified</option>
                {CONFIDENCE_LEVELS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!productId && !competitorProductId && <p className="mt-2 text-xs text-amber-600">Select a company product or a competitor product.</p>}
          {count !== "" && countValue < 0 && <p className="mt-2 text-xs text-rose-600">Count must be zero or greater.</p>}
          <Button type="button" variant="secondary" className="mt-2" disabled={!canAdd || create.isPending} onClick={handleAdd}>
            <Plus size={15} /> Add Prescription
          </Button>
        </div>
      )}
    </div>
  );
}
