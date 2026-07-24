"use client";

import { useMemo } from "react";
import { ConfiguredField } from "@/components/retailer-visits/ConfiguredField";
import { effectiveFields } from "@/lib/visitTemplateConfig";
import type { VisitTemplateSection } from "@/types/visitTemplate";

const CORE_KEYS = ["visit_purpose", "contact_person", "remarks", "location_exception_reason"];

export function VisitOutcomeSection({
  section,
  readOnly,
  draft,
  setField,
  setCustomValue,
}: {
  section: VisitTemplateSection | undefined;
  readOnly: boolean;
  draft: { visit_purpose: string; contact_person: string; remarks: string; custom_values: Record<string, unknown> };
  setField: (key: "contact_person" | "visit_purpose" | "remarks", value: string) => void;
  setCustomValue: (key: string, value: unknown) => void;
}) {
  const extraFields = useMemo(() => effectiveFields(section).filter((field) => !CORE_KEYS.includes(field.field_key)), [section]);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm" htmlFor="visit-purpose">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Visit Purpose</span>
        <input id="visit-purpose" value={draft.visit_purpose} disabled={readOnly} onChange={(event) => setField("visit_purpose", event.target.value)} placeholder="Routine call, order follow-up, ..." />
      </label>
      <label className="block text-sm" htmlFor="contact-person">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Contact Person</span>
        <input id="contact-person" value={draft.contact_person} disabled={readOnly} onChange={(event) => setField("contact_person", event.target.value)} placeholder="Who you met at the outlet" />
      </label>
      <label className="block text-sm sm:col-span-2" htmlFor="visit-remarks">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Remarks</span>
        <textarea id="visit-remarks" className="min-h-24 w-full" value={draft.remarks} disabled={readOnly} onChange={(event) => setField("remarks", event.target.value)} placeholder="Summarize the outcome of this visit" />
      </label>

      {extraFields.map((field) => (
        <ConfiguredField key={field.id} field={field} value={draft.custom_values[field.field_key]} onChange={(value) => setCustomValue(field.field_key, value)} disabled={readOnly} />
      ))}
    </div>
  );
}
