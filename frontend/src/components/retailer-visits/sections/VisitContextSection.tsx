"use client";

import { useMemo } from "react";
import { ConfiguredField } from "@/components/retailer-visits/ConfiguredField";
import { effectiveFields } from "@/lib/visitTemplateConfig";
import type { RetailerVisitDetail } from "@/types/retailerVisit";
import type { VisitTemplateSection } from "@/types/visitTemplate";

const CORE_KEYS = ["visit_date", "retailer_id", "territory_id", "beat_id", "mr_user_id", "contact_person", "visit_purpose"];

export function VisitContextSection({
  visit,
  section,
  retailerName,
  territoryName,
  beatName,
  mrName,
  readOnly,
  draft,
  setField,
  setCustomValue,
}: {
  visit: RetailerVisitDetail;
  section: VisitTemplateSection | undefined;
  retailerName: string;
  territoryName: string;
  beatName: string | null;
  mrName: string;
  readOnly: boolean;
  draft: { visit_date: string; custom_values: Record<string, unknown> };
  setField: (key: "visit_date", value: string) => void;
  setCustomValue: (key: string, value: unknown) => void;
}) {
  const extraFields = useMemo(() => effectiveFields(section).filter((field) => !CORE_KEYS.includes(field.field_key)), [section]);

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
        <div>
          <dt className="text-xs font-bold uppercase text-slate-400">Retailer</dt>
          <dd className="font-black text-slate-800">{retailerName}</dd>
        </div>
        <div>
          <dt className="text-xs font-bold uppercase text-slate-400">Territory</dt>
          <dd className="font-semibold text-slate-700">{territoryName}</dd>
        </div>
        <div>
          <dt className="text-xs font-bold uppercase text-slate-400">Beat</dt>
          <dd className="font-semibold text-slate-700">{beatName ?? "Not set"}</dd>
        </div>
        <div>
          <dt className="text-xs font-bold uppercase text-slate-400">MR</dt>
          <dd className="font-semibold text-slate-700">{mrName}</dd>
        </div>
      </dl>

      <label className="block max-w-xs text-sm" htmlFor="visit-date">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Visit Date</span>
        <input id="visit-date" type="date" value={draft.visit_date} disabled={readOnly} onChange={(event) => setField("visit_date", event.target.value)} />
      </label>

      {extraFields.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {extraFields.map((field) => (
            <ConfiguredField key={field.id} field={field} value={draft.custom_values[field.field_key]} onChange={(value) => setCustomValue(field.field_key, value)} disabled={readOnly} />
          ))}
        </div>
      )}

      {visit.location_exception_reason && (
        <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">Location exception reason on file: {visit.location_exception_reason}</p>
      )}
    </div>
  );
}
