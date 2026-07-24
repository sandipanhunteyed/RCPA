"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { duplicateCheckMasterRequest, createMasterRequest, submitMasterRequest } from "@/lib/masterRequestsApi";
import { buildMasterOption } from "@/lib/masterSourceRegistry";
import type { MasterRecord } from "@/types/master";
import type { DuplicateMatch, MasterRequestValuesByType } from "@/types/masterRequest";
import type { OptionsSource } from "@/types/template";

// Survey has only ever supported these five request types (see FIELD_CONFIGS below). Kept as a
// local alias -- rather than the shared MasterRequestType -- so Phase 6 additions elsewhere
// (Beat, Practice Location, ...) don't ripple into this module's exhaustive type mappings.
export type SurveyMasterRequestType = "doctor" | "retailer" | "hospital" | "competitor" | "territory";

export type SurveyRequestModalConfig = {
  fieldKey: string;
  title: string;
  button: string;
  masterType: SurveyMasterRequestType;
  initialName: string;
};

export type SurveySubmittedMasterRequest = {
  requestId: string;
  masterType: SurveyMasterRequestType;
  requestedName: string;
  status: "submitted";
};

type FieldConfig = {
  key: string;
  label: string;
  required?: boolean;
  type?: "text" | "email" | "number";
  source?: OptionsSource;
};

const FIELD_CONFIGS: Record<SurveyMasterRequestType, FieldConfig[]> = {
  doctor: [
    { key: "name", label: "Doctor Name", required: true },
    { key: "phone", label: "Phone" },
    { key: "registration_number", label: "Registration Number" },
    { key: "territory_id", label: "Territory", source: "territory_master" },
    { key: "hospital_id", label: "Hospital / Clinic", source: "hospital_master" },
    { key: "speciality_id", label: "Speciality", source: "speciality_master" },
    { key: "degree_id", label: "Degree", source: "degree_master" },
  ],
  retailer: [
    { key: "name", label: "Retailer Name", required: true },
    { key: "contact_person", label: "Contact Person" },
    { key: "phone", label: "Phone" },
    { key: "territory_id", label: "Territory", source: "territory_master" },
    { key: "address", label: "Address" },
    { key: "gst", label: "GST Number" },
  ],
  hospital: [
    { key: "name", label: "Hospital / Clinic Name", required: true },
    { key: "hospital_type", label: "Hospital Type" },
    { key: "phone", label: "Phone" },
    { key: "email", label: "Email", type: "email" },
    { key: "territory_id", label: "Territory", source: "territory_master" },
    { key: "address", label: "Address" },
  ],
  competitor: [
    { key: "name", label: "Competitor Name", required: true },
    { key: "company_master_id", label: "Company", source: "company_master" },
    { key: "product_id", label: "Product", source: "product_master" },
    { key: "brand", label: "Brand" },
    { key: "pack", label: "Pack" },
    { key: "strength", label: "Strength" },
    { key: "mrp", label: "MRP", type: "number" },
    { key: "ptr", label: "PTR", type: "number" },
    { key: "pts", label: "PTS", type: "number" },
    { key: "category", label: "Category" },
  ],
  territory: [
    { key: "name", label: "Area / Territory Name", required: true },
    { key: "pincode", label: "Pincode" },
    { key: "area", label: "Area" },
    { key: "city", label: "City" },
    { key: "district", label: "District" },
    { key: "state", label: "State" },
    { key: "region_id", label: "Region", source: "region_master" },
    { key: "zone_id", label: "Zone", source: "zone_master" },
    { key: "beat", label: "Beat" },
  ],
};

function emptyValues(masterType: SurveyMasterRequestType, initialName: string) {
  const values: Record<string, string> = {};
  FIELD_CONFIGS[masterType].forEach((field) => {
    values[field.key] = field.key === "name" ? initialName : "";
  });
  return values;
}

function normalizeValues<T extends SurveyMasterRequestType>(masterType: T, values: Record<string, string>): MasterRequestValuesByType[T] {
  const output: Record<string, string | null> = {};
  for (const field of FIELD_CONFIGS[masterType]) {
    const value = (values[field.key] ?? "").trim();
    output[field.key] = value || null;
  }
  output.name = (values.name ?? "").trim();
  return output as MasterRequestValuesByType[T];
}

function validate(masterType: SurveyMasterRequestType, values: Record<string, string>) {
  const required = FIELD_CONFIGS[masterType].filter((field) => field.required);
  const missing = required.filter((field) => !(values[field.key] ?? "").trim());
  if (missing.length) {
    return `${missing[0].label} is required.`;
  }
  return null;
}

export function SurveyMasterRequestModal({
  config,
  optionsBySource,
  onClose,
  onRequestSubmitted,
  onUseExisting,
}: {
  config: SurveyRequestModalConfig | null;
  optionsBySource: Record<string, MasterRecord[]>;
  onClose: () => void;
  onRequestSubmitted: (request: SurveySubmittedMasterRequest) => void;
  onUseExisting: (match: DuplicateMatch, fieldKey: string) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<"form" | "duplicates">("form");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [matches, setMatches] = useState<DuplicateMatch[]>([]);

  useEffect(() => {
    if (!config) {
      setValues({});
      setMode("form");
      setError(null);
      setMatches([]);
      setChecking(false);
      setCreating(false);
      return;
    }
    setValues(emptyValues(config.masterType, config.initialName));
    setMode("form");
    setError(null);
    setMatches([]);
    setChecking(false);
    setCreating(false);
  }, [config]);

  const fields = useMemo(() => (config ? FIELD_CONFIGS[config.masterType] : []), [config]);

  if (!config) return null;

  const activeConfig = config;

  async function runCreate() {
    const validationError = validate(activeConfig.masterType, values);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setCreating(true);
    try {
      const payload = normalizeValues(activeConfig.masterType, values);
      const created = await createMasterRequest(activeConfig.masterType, payload);
      const submitted = await submitMasterRequest(created.id);
      onRequestSubmitted({
        requestId: submitted.request.id,
        masterType: submitted.request.master_type as SurveyMasterRequestType,
        requestedName: submitted.request.requested_name,
        status: "submitted",
      });
      toast({ title: "Request submitted", description: `${created.requested_name} submitted for approval.`, tone: "success" });
      onClose();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not submit the request right now.");
    } finally {
      setCreating(false);
    }
  }

  async function handleContinue() {
    const validationError = validate(activeConfig.masterType, values);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setChecking(true);
    try {
      const payload = normalizeValues(activeConfig.masterType, values);
      const result = await duplicateCheckMasterRequest(activeConfig.masterType, payload);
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

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 py-8">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <h3 className="text-xl font-black text-brand-900">{activeConfig.title}</h3>
            <p className="mt-1 text-sm text-slate-500">
              {mode === "form" ? "Create a new master request without leaving the survey." : "Possible existing matches were found. Review them before creating a duplicate request."}
            </p>
          </div>
          <button
            type="button"
            onClick={creating ? undefined : onClose}
            className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            aria-label="Close request modal"
            disabled={creating}
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-5 px-6 py-5">
          {error ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
              {error}
            </div>
          ) : null}

          {mode === "form" ? (
            <div className="grid gap-4 md:grid-cols-2">
              {fields.map((field) => {
                const sourceOptions = field.source ? optionsBySource[field.source] ?? [] : [];
                const builtOptions = field.source ? sourceOptions.map((option) => buildMasterOption(field.source!, option)) : [];

                return (
                  <label key={field.key} className={field.key === "address" ? "space-y-1 text-sm font-bold text-slate-600 md:col-span-2" : "space-y-1 text-sm font-bold text-slate-600"}>
                    <span>{field.label}{field.required ? " *" : ""}</span>
                    {field.source ? (
                      <select value={values[field.key] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}>
                        <option value="">Select {field.label}</option>
                        {builtOptions.map((option, index) => (
                          <option key={`${field.key}:${option.value}:${index}`} value={String(option.raw.id ?? option.value)}>
                            {option.secondaryLabel ? `${option.label} - ${option.secondaryLabel}` : option.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.type ?? "text"}
                        value={values[field.key] ?? ""}
                        onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                        placeholder={field.label}
                      />
                    )}
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {matches.map((match, index) => (
                <div key={`${match.source}:${match.entity_id ?? match.label}:${index}`} className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-black text-brand-900">{match.label}</p>
                    <Badge tone={match.source === "official_master" ? "green" : "amber"}>
                      {match.source === "official_master" ? "Official master" : "Pending request"}
                    </Badge>
                    <span className="text-xs font-bold text-slate-500">Score {match.score}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{match.reason}</p>
                  {match.source === "official_master" && match.entity_id ? (
                    <Button
                      type="button"
                      className="mt-3"
                      variant="secondary"
                      onClick={() => {
                        onUseExisting(match, activeConfig.fieldKey);
                        toast({ title: "Existing master selected", description: "Survey field connection will be added in the next phase.", tone: "success" });
                        onClose();
                      }}
                    >
                      Use Existing
                    </Button>
                  ) : (
                    <p className="mt-3 text-xs font-semibold text-slate-500">Pending requests cannot be selected in this phase.</p>
                  )}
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
              <Button type="button" variant="secondary" disabled={creating} onClick={onClose}>Cancel</Button>
              <Button type="button" disabled={creating} onClick={runCreate}>
                {creating ? <><Loader2 size={16} className="animate-spin" /> Creating...</> : "Create Request Anyway"}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="secondary" disabled={creating} onClick={onClose}>Cancel</Button>
              <Button type="button" disabled={checking || creating} onClick={handleContinue}>
                {checking ? <><Loader2 size={16} className="animate-spin" /> Checking...</> : creating ? <><Loader2 size={16} className="animate-spin" /> Creating...</> : "Continue"}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
