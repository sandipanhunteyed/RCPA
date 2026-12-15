"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { createMasterRequest, duplicateCheckMasterRequest, submitMasterRequest } from "@/lib/masterRequestsApi";
import { useHospitals, useTerritories } from "@/lib/visitMasterOptions";
import type { DuplicateMatch, MasterRequestSummary, MasterRequestType } from "@/types/masterRequest";

type FieldConfig = {
  key: string;
  label: string;
  required?: boolean;
  type?: "text" | "email" | "number" | "time" | "select" | "textarea";
  options?: "territory" | "hospital" | "location_type" | "clinic_days";
  visibleWhen?: (values: Record<string, string>) => boolean;
};

const LOCATION_TYPES = ["clinic", "hospital", "nursing_home", "diagnostic_centre", "personal_chamber", "retailer_chamber", "other"];
const CLINIC_DAYS_OPTIONS = ["Mon - Sat", "Mon - Fri", "Daily (Mon - Sun)", "Mon, Wed, Fri", "Tue, Thu, Sat", "Sat - Sun"];

const FIELD_CONFIGS: Partial<Record<MasterRequestType, FieldConfig[]>> = {
  doctor: [
    { key: "name", label: "Doctor Name", required: true },
    { key: "phone", label: "Phone" },
    { key: "registration_number", label: "Registration Number" },
    { key: "territory_id", label: "Territory", type: "select", options: "territory" },
    { key: "hospital_id", label: "Hospital / Clinic", type: "select", options: "hospital" },
    { key: "clinic_name", label: "Clinic / Chamber Name" },
    { key: "clinic_days", label: "Clinic Days", type: "select", options: "clinic_days" },
    { key: "clinic_start_time", label: "Clinic Start Time", type: "time" },
    { key: "clinic_end_time", label: "Clinic End Time", type: "time" },
    { key: "clinic_address", label: "Clinic / Chamber Address", type: "textarea" },
  ],
  retailer: [
    { key: "name", label: "Retailer Name", required: true },
    { key: "contact_person", label: "Contact Person" },
    { key: "phone", label: "Phone" },
    { key: "territory_id", label: "Territory", type: "select", options: "territory" },
    { key: "address", label: "Address", type: "textarea" },
    { key: "gst", label: "GST Number" },
  ],
  hospital: [
    { key: "name", label: "Hospital / Clinic Name", required: true },
    { key: "hospital_type", label: "Hospital Type" },
    { key: "phone", label: "Phone" },
    { key: "email", label: "Email", type: "email" },
    { key: "territory_id", label: "Territory", type: "select", options: "territory" },
    { key: "address", label: "Address", type: "textarea" },
  ],
  competitor: [
    { key: "name", label: "Competitor Name", required: true },
    { key: "brand", label: "Brand" },
    { key: "pack", label: "Pack" },
    { key: "strength", label: "Strength" },
    { key: "category", label: "Category" },
  ],
  beat: [
    { key: "name", label: "Beat Name", required: true },
    { key: "territory_id", label: "Territory", type: "select", options: "territory", required: true },
    { key: "code", label: "Beat Code" },
    { key: "description", label: "Description", type: "textarea" },
  ],
  practice_location: [
    { key: "location_type", label: "Location Type", type: "select", options: "location_type", required: true },
    { key: "clinic_name", label: "Clinic / Location Name", required: true },
    { key: "hospital_id", label: "Hospital", type: "select", options: "hospital", visibleWhen: (values) => values.location_type === "hospital" },
    { key: "city", label: "City" },
    { key: "clinic_days", label: "Clinic Days", type: "select", options: "clinic_days" },
    { key: "clinic_start_time", label: "Clinic Start Time", type: "time" },
    { key: "clinic_end_time", label: "Clinic End Time", type: "time" },
    { key: "address", label: "Address", type: "textarea" },
  ],
};

export type MasterRequestDialogConfig = {
  masterType: MasterRequestType;
  title: string;
  initialName?: string;
  /** Values the caller already knows (e.g. doctor_id from the section the dialog was opened from) --
   * merged into the submitted payload without rendering an editable field for them. */
  fixedValues?: Record<string, string>;
};

export function MasterRequestCreateDialog({
  config,
  onClose,
  onSubmitted,
}: {
  config: MasterRequestDialogConfig | null;
  onClose: () => void;
  onSubmitted: (request: MasterRequestSummary) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<"form" | "duplicates">("form");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [matches, setMatches] = useState<DuplicateMatch[]>([]);

  const territories = useTerritories();
  const hospitals = useHospitals();

  useEffect(() => {
    if (!config) {
      setValues({});
      setMode("form");
      setError(null);
      setMatches([]);
      return;
    }
    const fields = FIELD_CONFIGS[config.masterType] ?? [];
    const seeded: Record<string, string> = {};
    fields.forEach((field) => {
      seeded[field.key] = field.key === "name" || field.key === "clinic_name" ? config.initialName ?? "" : field.key === "location_type" ? "clinic" : "";
    });
    setValues(seeded);
    setMode("form");
    setError(null);
    setMatches([]);
    setChecking(false);
    setCreating(false);
  }, [config]);

  const fields = useMemo(() => (config ? (FIELD_CONFIGS[config.masterType] ?? []) : []), [config]);
  const visibleFields = useMemo(() => fields.filter((field) => !field.visibleWhen || field.visibleWhen(values)), [fields, values]);

  if (!config) return null;
  const activeConfig = config;

  function validate(): string | null {
    const missing = visibleFields.find((field) => field.required && !(values[field.key] ?? "").trim());
    return missing ? `${missing.label} is required.` : null;
  }

  function buildPayload(): Record<string, unknown> {
    const payload: Record<string, unknown> = { ...(activeConfig.fixedValues ?? {}) };
    for (const field of visibleFields) {
      const value = (values[field.key] ?? "").trim();
      payload[field.key] = value || null;
    }
    return payload;
  }

  async function runCreate() {
    setError(null);
    setCreating(true);
    try {
      const payload = buildPayload();
      const created = await createMasterRequest(activeConfig.masterType, payload as never);
      const submitted = await submitMasterRequest(created.id);
      toast({ title: "Request submitted", description: `${created.requested_name} submitted for approval.`, tone: "success" });
      onSubmitted(submitted.request);
      onClose();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not submit the request right now.");
    } finally {
      setCreating(false);
    }
  }

  async function handleContinue() {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setChecking(true);
    try {
      const payload = buildPayload();
      const result = await duplicateCheckMasterRequest(activeConfig.masterType, payload as never);
      if (!result.matches.length) {
        await runCreate();
        return;
      }
      setMatches(result.matches);
      setMode("duplicates");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not check duplicates right now.");
    } finally {
      setChecking(false);
    }
  }

  function renderField(field: FieldConfig) {
    if (field.type === "select") {
      const options = field.options === "territory" ? territories.data : field.options === "hospital" ? hospitals.data : null;
      return (
        <select
          value={values[field.key] ?? ""}
          onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
        >
          <option value="">Select {field.label}...</option>
          {field.options === "location_type"
            ? LOCATION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type.replaceAll("_", " ")}
                </option>
              ))
            : field.options === "clinic_days"
              ? CLINIC_DAYS_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))
              : options?.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
        </select>
      );
    }
    if (field.type === "textarea") {
      return <textarea rows={3} value={values[field.key] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} placeholder={field.label} />;
    }
    return (
      <input
        type={field.type ?? "text"}
        value={values[field.key] ?? ""}
        onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
        placeholder={field.label}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 py-8">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <h3 className="text-xl font-black text-brand-900">{activeConfig.title}</h3>
            <p className="mt-1 text-sm text-slate-500">
              {mode === "form" ? "This creates a Master Request for admin review -- no new record is created directly." : "Possible existing matches were found. Review them before creating a duplicate request."}
            </p>
          </div>
          <button type="button" onClick={creating ? undefined : onClose} className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-60" aria-label="Close request dialog" disabled={creating}>
            <X size={16} />
          </button>
        </div>

        <div className="space-y-5 px-6 py-5">
          {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div> : null}

          {mode === "form" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {visibleFields.map((field) => (
                <label key={field.key} className={field.type === "textarea" ? "space-y-1 text-sm font-bold text-slate-600 sm:col-span-2" : "space-y-1 text-sm font-bold text-slate-600"}>
                  <span>
                    {field.label}
                    {field.required ? " *" : ""}
                  </span>
                  {renderField(field)}
                </label>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {matches.map((match, index) => (
                <div key={`${match.source}:${match.entity_id ?? match.label}:${index}`} className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-black text-brand-900">{match.label}</p>
                    <Badge tone={match.source === "official_master" ? "green" : "amber"}>{match.source === "official_master" ? "Official master" : "Pending request"}</Badge>
                    <span className="text-xs font-bold text-slate-500">Score {match.score}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{match.reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-6 py-4">
          {mode === "duplicates" ? (
            <>
              <Button type="button" variant="secondary" disabled={creating} onClick={() => { setMode("form"); setError(null); }}>
                Back
              </Button>
              <Button type="button" variant="secondary" disabled={creating} onClick={onClose}>
                Cancel
              </Button>
              <Button type="button" disabled={creating} onClick={runCreate}>
                {creating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Creating...
                  </>
                ) : (
                  "Create Request Anyway"
                )}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="secondary" disabled={creating} onClick={onClose}>
                Cancel
              </Button>
              <Button type="button" disabled={checking || creating} onClick={handleContinue}>
                {checking ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Checking...
                  </>
                ) : creating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Submitting...
                  </>
                ) : (
                  "Submit Request"
                )}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
