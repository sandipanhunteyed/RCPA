"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useQueries } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronDown, Circle, Cloud, CloudOff, Plus, RotateCcw, Save, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PhoneActions } from "@/components/ui/PhoneActions";
import {
  SurveyMasterRequestModal,
  type SurveyRequestModalConfig,
  type SurveySubmittedMasterRequest,
} from "@/components/survey/SurveyMasterRequestModal";
import { api, pageUrl } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import { buildMasterOption, dedupeMasterOptions, getMasterSourceConfig, type MasterOption } from "@/lib/masterSourceRegistry";
import { groupTemplateFields, resolveFieldOptionsSource } from "@/lib/templatePresentation";
import type { Page, MasterRecord } from "@/types/master";
import type { DynamicFormProps, PendingSurveyMasterSelection } from "@/types/survey";
import type { OptionsSource } from "@/types/template";

type PendingSurveyOption = MasterOption & {
  source: "master_request";
  masterType: PendingSurveyMasterSelection["master_type"];
  requestId: string;
  officialMasterId: null;
  status: "submitted";
  displayValue: string;
};

function isPendingSurveySelection(value: unknown): value is PendingSurveyMasterSelection {
  return Boolean(
    value &&
      typeof value === "object" &&
      "source" in value &&
      (value as { source?: unknown }).source === "master_request" &&
      "request_id" in value &&
      "display_value" in value,
  );
}

function isPendingSurveyOption(option: MasterOption | PendingSurveyOption | undefined): option is PendingSurveyOption {
  return Boolean(option && "source" in option && option.source === "master_request");
}

function fieldValueToString(value: unknown) {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (isPendingSurveySelection(value)) return value.display_value;
  if (typeof value === "object" && value && "display_value" in value && typeof (value as { display_value?: unknown }).display_value === "string") {
    return String((value as { display_value: string }).display_value);
  }
  return String(value);
}

function buildPendingSurveyOption(request: SurveySubmittedMasterRequest): PendingSurveyOption {
  return {
    value: `request:${request.requestId}`,
    label: request.requestedName,
    source: "master_request",
    masterType: request.masterType,
    requestId: request.requestId,
    officialMasterId: null,
    status: "submitted",
    displayValue: request.requestedName,
    secondaryLabel: "Pending approval",
    raw: { id: `request:${request.requestId}`, name: request.requestedName } as MasterRecord,
  };
}

function appendCurrentOption(source: OptionsSource, options: MasterRecord[], rawValue: string) {
  if (!rawValue.trim()) return options;
  const hasCurrent = options.some((option) => {
    const built = buildMasterOption(source, option);
    return built.value.toLowerCase() === rawValue.toLowerCase() || built.label.toLowerCase() === rawValue.toLowerCase();
  });
  if (hasCurrent) return options;
  return [...options, { id: `current-${rawValue}`, name: rawValue, area: rawValue } as MasterRecord];
}

const REQUEST_BUTTONS: Record<string, Omit<SurveyRequestModalConfig, "fieldKey" | "initialName">> = {
  retail_name: { title: "Request New Retailer", button: "+ Request New Retailer", masterType: "retailer" },
  area: { title: "Request New Area / Territory", button: "+ Request New Area / Territory", masterType: "territory" },
  competitor_1: { title: "Request New Competitor", button: "+ Request New Competitor", masterType: "competitor" },
  competitor_2: { title: "Request New Competitor", button: "+ Request New Competitor", masterType: "competitor" },
  competitor_3: { title: "Request New Competitor", button: "+ Request New Competitor", masterType: "competitor" },
  new_dr_name: { title: "Request New Doctor", button: "+ Request New Doctor", masterType: "doctor" },
  hospital_clinic_name: { title: "Request New Hospital / Clinic", button: "+ Request New Hospital / Clinic", masterType: "hospital" },
};

export function DynamicSurveyForm({ fields, initialValues, locked, onSave }: DynamicFormProps) {
  const [draftSavedAt, setDraftSavedAt] = useState<Date>();
  const [savingState, setSavingState] = useState<"ready" | "saving" | "saved">("ready");
  const [online, setOnline] = useState(true);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [requestModal, setRequestModal] = useState<SurveyRequestModalConfig | null>(null);
  const [requestResults, setRequestResults] = useState<Record<string, { kind: "existing" | "requested"; label: string }>>({});
  const [pendingOptionsByField, setPendingOptionsByField] = useState<Record<string, PendingSurveyOption[]>>({});
  const [pendingSelections, setPendingSelections] = useState<Record<string, PendingSurveyMasterSelection>>({});

  const form = useForm<Record<string, unknown>>({ defaultValues: initialValues ?? {}, mode: "onChange" });

  const activeFields = useMemo(() => [...fields].filter((f) => f.is_active).sort((a, b) => a.sort_order - b.sort_order), [fields]);
  const activeFieldKeys = useMemo(() => new Set(activeFields.map((field) => field.field_key)), [activeFields]);
  const grouped = useMemo(() => groupTemplateFields(activeFields), [activeFields]);

  const dropdownSources = Array.from(new Set(activeFields.map((field) => resolveFieldOptionsSource(field)).filter((source) => Boolean(getMasterSourceConfig(source).apiEndpoint))));

  const optionQueries = useQueries({
    queries: dropdownSources.map((source) => ({
      queryKey: ["options", source],
      queryFn: () => api<Page<MasterRecord>>(pageUrl(getMasterSourceConfig(source).apiEndpoint!, { size: 200, is_active: true })),
    })),
  });

  const optionsBySource = Object.fromEntries(dropdownSources.map((source, index) => [source, normalizeApiList<MasterRecord>(optionQueries[index]?.data)])) as Record<string, MasterRecord[]>;

  const territoryOptions = optionsBySource.territory_master ?? [];
  const specialityOptions = optionsBySource.speciality_master ?? [];
  const degreeOptions = optionsBySource.degree_master ?? [];
  const hospitalOptions = optionsBySource.hospital_master ?? [];

  useEffect(() => {
    setOpenSections(Object.fromEntries(Object.keys(grouped).map((section, index) => [section, index === 0])));
  }, [grouped]);

  useEffect(() => {
    const initialPending = Object.fromEntries(
      Object.entries(initialValues ?? {}).filter(([, value]) => isPendingSurveySelection(value)) as Array<[string, PendingSurveyMasterSelection]>,
    );
    setPendingSelections(initialPending);
  }, [initialValues]);

  useEffect(() => {
    setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const sub = form.watch((value) => {
      setSavingState("saving");
      const t = setTimeout(() => {
        localStorage.setItem("rcpa-autosave", JSON.stringify(value));
        setDraftSavedAt(new Date());
        setSavingState("saved");
      }, 700);
      return () => clearTimeout(t);
    });
    return () => sub.unsubscribe();
  }, [form]);

  function setIfPresent(fieldKey: string, value: unknown) {
    if (!activeFieldKeys.has(fieldKey) || value === undefined || value === null || value === "") return;
    form.setValue(fieldKey, value, { shouldDirty: true, shouldTouch: true });
  }

  function clearPendingSelection(fieldKey: string) {
    setPendingSelections((current) => {
      if (!current[fieldKey]) return current;
      const next = { ...current };
      delete next[fieldKey];
      return next;
    });
  }

  function fieldPendingSelection(fieldKey: string, rawValue: unknown) {
    if (isPendingSurveySelection(rawValue)) return rawValue;
    return pendingSelections[fieldKey];
  }

  function fieldOptions(fieldKey: string, source: OptionsSource, rawValue: unknown) {
    const currentValue = fieldValueToString(rawValue);
    const sourceOptions = optionsBySource[source] ?? [];
    const masterOptions = appendCurrentOption(source, sourceOptions, currentValue);
    const builtOptions = masterOptions.map((option) => buildMasterOption(source, option));
    return dedupeMasterOptions([...builtOptions, ...(pendingOptionsByField[fieldKey] ?? [])], source);
  }

  function findOption(fieldKey: string, source: OptionsSource, rawValue: unknown) {
    const pendingSelection = fieldPendingSelection(fieldKey, rawValue);
    const currentValue = fieldValueToString(rawValue).trim().toLowerCase();
    const options = fieldOptions(fieldKey, source, rawValue);
    if (!currentValue && !pendingSelection) return undefined;
    return options.find((option) => {
      if (pendingSelection && isPendingSurveyOption(option)) {
        return option.requestId === pendingSelection.request_id;
      }
      return option.value.trim().toLowerCase() === currentValue || option.label.trim().toLowerCase() === currentValue;
    });
  }

  const doctorNameField = useMemo(() => activeFields.find((field) => field.auto_master_mapping === "doctor.name" || field.field_key === "new_dr_name"), [activeFields]);
  const watchedDoctorName = form.watch(doctorNameField?.field_key ?? "");
  const selectedDoctor = useMemo(() => {
    if (!doctorNameField) return undefined;
    return findOption(doctorNameField.field_key, "doctor_master", watchedDoctorName);
  }, [doctorNameField, pendingOptionsByField, pendingSelections, optionsBySource.doctor_master, watchedDoctorName]);

  function applyMasterAutofill(fieldKey: string, rawValue: unknown) {
    const field = activeFields.find((item) => item.field_key === fieldKey);
    if (!field) return;
    const source = resolveFieldOptionsSource(field);
    const option = findOption(fieldKey, source, rawValue);
    if (!option || isPendingSurveyOption(option)) return;

    if (source === "retailer_master") {
      setIfPresent("retail_contact_no", option.raw.phone);
      const territory = territoryOptions.find((item) => item.id === option.raw.territory_id);
      setIfPresent("area", territory ? buildMasterOption("territory_master", territory).value : option.raw.area);
      return;
    }

    if (source === "competitor_master") {
      const suffix = field.field_key.match(/(\d+)/)?.[1] ?? field.auto_master_mapping?.match(/competitor\.(\d+)/)?.[1];
      if (suffix) {
        setIfPresent(`mrp_${suffix}`, option.raw.mrp ?? "");
      }
      return;
    }

    if (source === "doctor_master") {
      const speciality = specialityOptions.find((item) => item.id === option.raw.speciality_id);
      const degree = degreeOptions.find((item) => item.id === option.raw.degree_id);
      const hospital = hospitalOptions.find((item) => item.id === option.raw.hospital_id);
      const territory = territoryOptions.find((item) => item.id === option.raw.territory_id);
      setIfPresent(field.field_key, option.raw.name);
      setIfPresent("doctor_code", option.raw.doctor_code);
      setIfPresent("doctor_phone", option.raw.phone);
      setIfPresent("speciality", speciality?.name);
      setIfPresent("degree", degree?.name);
      setIfPresent("hospital_clinic_name", hospital?.name);
      setIfPresent("area", territory ? buildMasterOption("territory_master", territory).value : option.raw.area);
    }
  }

  function handleFieldChange(fieldKey: string, nextValue: string) {
    clearPendingSelection(fieldKey);
    form.setValue(fieldKey, nextValue, { shouldDirty: true, shouldTouch: true });
    applyMasterAutofill(fieldKey, nextValue);
  }

  function handleRequestSubmitted(request: SurveySubmittedMasterRequest) {
    if (!requestModal) return;
    const pendingOption = buildPendingSurveyOption(request);
    const pendingValue: PendingSurveyMasterSelection = {
      source: "master_request",
      master_type: request.masterType,
      request_id: request.requestId,
      official_master_id: null,
      display_value: request.requestedName,
      request_status: "submitted",
    };
    setPendingOptionsByField((current) => ({
      ...current,
      [requestModal.fieldKey]: [...(current[requestModal.fieldKey] ?? []).filter((option) => option.requestId !== request.requestId), pendingOption],
    }));
    setPendingSelections((current) => ({ ...current, [requestModal.fieldKey]: pendingValue }));
    setRequestResults((current) => ({ ...current, [requestModal.fieldKey]: { kind: "requested", label: request.requestedName } }));
    form.setValue(requestModal.fieldKey, pendingValue, { shouldDirty: true, shouldTouch: true });
    setRequestModal(null);
  }

  async function submit(status: boolean) {
    const valid = await form.trigger();
    if (!valid) return;
    const values = form.getValues();
    await onSave(activeFields.map((field) => ({ field_id: field.id, field_key: field.field_key, value: values[field.field_key] ?? null })), status);
  }

  const values = form.watch();
  const completed = activeFields.filter((field) => Boolean(values[field.field_key])).length;
  const required = activeFields.filter((field) => field.required);
  const requiredDone = required.filter((field) => Boolean(values[field.field_key])).length;
  const completion = Math.round((completed / Math.max(activeFields.length, 1)) * 100);
  const duplicateSignals = activeFields.filter((field) => {
    const source = resolveFieldOptionsSource(field);
    if (!getMasterSourceConfig(source).apiEndpoint) return false;
    const value = fieldValueToString(values[field.field_key]).trim().toLowerCase();
    const options = optionsBySource[source] ?? [];
    return value.length > 2 && options.some((option) => {
      const built = buildMasterOption(source, option);
      return built.value.toLowerCase() === value || built.label.toLowerCase() === value;
    });
  });

  return (
    <>
      <form className="space-y-4" onSubmit={(event) => event.preventDefault()}>
        <div className="rounded-2xl border border-brand-100 bg-gradient-to-r from-brand-50 to-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-black text-brand-700 shadow-sm"><Sparkles size={14} /> Dynamic RCPA form</div>
              <p className="mt-2 text-sm font-semibold text-slate-600">{completed}/{activeFields.length} fields complete. Required {requiredDone}/{required.length}.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <Badge tone={online ? "green" : "red"}>{online ? <Cloud size={13} /> : <CloudOff size={13} />} {online ? "Online" : "Offline"}</Badge>
              <Badge tone={savingState === "saving" ? "amber" : "green"}>{savingState === "saving" ? "Saving..." : draftSavedAt ? `Saved ${draftSavedAt.toLocaleTimeString()}` : "Draft ready"}</Badge>
              {duplicateSignals.length > 0 && <Badge tone="amber"><AlertTriangle size={13} /> Duplicate detected</Badge>}
            </div>
          </div>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-gradient-to-r from-brand-600 to-emerald-400 transition-all" style={{ width: `${completion}%` }} /></div>
        </div>

        {Object.entries(grouped).map(([section, sectionFields]) => {
          const sectionDone = sectionFields.filter((field) => Boolean(values[field.field_key])).length;
          const sectionRequired = sectionFields.filter((field) => field.required).length;
          const sectionRequiredDone = sectionFields.filter((field) => field.required && Boolean(values[field.field_key])).length;
          const isOpen = openSections[section] ?? false;
          return (
            <section key={section} className="overflow-hidden rounded-2xl border border-white/70 bg-white/90 shadow-soft backdrop-blur">
              <button type="button" onClick={() => setOpenSections((current) => ({ ...current, [section]: !isOpen }))} className="flex w-full items-center justify-between gap-4 p-4 text-left">
                <div className="flex items-center gap-3">
                  <div className={`grid size-10 place-items-center rounded-xl ${sectionDone === sectionFields.length ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{sectionDone === sectionFields.length ? <CheckCircle2 size={18} /> : <Circle size={18} />}</div>
                  <div>
                    <h3 className="text-base font-black text-brand-900">{section}</h3>
                    <p className="text-xs font-semibold text-slate-500">{sectionDone}/{sectionFields.length} complete - required {sectionRequiredDone}/{sectionRequired}</p>
                  </div>
                </div>
                <ChevronDown className={`text-slate-400 transition ${isOpen ? "rotate-180" : ""}`} size={18} />
              </button>
              {isOpen && (
                <div className="grid gap-4 border-t border-slate-100 p-4 md:grid-cols-2">
                  {sectionFields.map((field) => {
                    const fieldError = form.formState.errors[field.field_key];
                    const source = resolveFieldOptionsSource(field);
                    const sourceConfig = getMasterSourceConfig(source);
                    const rawFieldValue = values[field.field_key];
                    const pendingSelection = fieldPendingSelection(field.field_key, rawFieldValue);
                    const currentValue = fieldValueToString(rawFieldValue);
                    const builtOptions = sourceConfig.apiEndpoint ? fieldOptions(field.field_key, source, rawFieldValue) : [];
                    const staticOptions: MasterOption[] = field.options_json && Array.isArray(field.options_json)
                      ? field.options_json.map((item) => ({
                          value: String(item),
                          label: String(item),
                          secondaryLabel: undefined,
                          raw: { id: String(item), name: String(item) } as MasterRecord,
                        }))
                      : [];
                    const options: MasterOption[] = staticOptions.length ? staticOptions : builtOptions;
                    const datalistId = `${field.id}-options`;
                    const hasMasterSource = Boolean(sourceConfig.apiEndpoint);
                    const matchedOption = hasMasterSource ? findOption(field.field_key, source, rawFieldValue) : undefined;
                    const selectedExistingDoctor = Boolean(selectedDoctor && !isPendingSurveyOption(selectedDoctor) && (field.field_key === "doctor_code" || field.field_key === "doctor_phone"));
                    const registerProps = form.register(field.field_key, { required: field.required });
                    const showPhoneActions = field.field_key === "doctor_phone" || field.field_key === "retail_contact_no";
                    const displayLabel = pendingSelection ? "Pending approval" : matchedOption ? (isPendingSurveyOption(matchedOption) ? "Pending approval" : "Official") : "Create new allowed";
                    const displayClass = pendingSelection || isPendingSurveyOption(matchedOption) ? "text-amber-600" : matchedOption ? "text-emerald-600" : "text-brand-700";
                    return (
                      <div key={field.id} className={field.field_type === "textarea" ? "md:col-span-2" : ""}>
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <label>{field.label}{field.required ? " *" : ""}</label>
                          {hasMasterSource && currentValue && <span className={`text-[11px] font-bold ${displayClass}`}>{displayLabel}</span>}
                        </div>
                        {field.field_type === "textarea" ? (
                          <textarea disabled={locked} placeholder={field.placeholder ?? "Add remarks"} {...registerProps} />
                        ) : field.field_type === "boolean" ? (
                          <label className="mt-2 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-bold normal-case tracking-normal text-slate-700"><input disabled={locked} type="checkbox" className="size-5" {...registerProps} /> Yes / completed</label>
                        ) : field.field_type === "dropdown" || field.field_type === "multi_select" ? (
                          <select
                            disabled={locked}
                            multiple={field.field_type === "multi_select"}
                            {...registerProps}
                            value={pendingSelection && matchedOption ? matchedOption.value : currentValue}
                            onChange={(event) => handleFieldChange(field.field_key, event.target.value)}
                          >
                            <option value="">Select {field.label}</option>
                            {options.map((option) => <option key={`${field.id}-${option.value}`} value={isPendingSurveyOption(option as PendingSurveyOption) ? option.value : option.value}>{option.secondaryLabel ? `${option.label}  -  ${option.secondaryLabel}` : option.label}</option>)}
                          </select>
                        ) : (
                          <div className="space-y-2">
                            <input
                              disabled={locked}
                              readOnly={selectedExistingDoctor}
                              list={hasMasterSource ? datalistId : undefined}
                              type={field.field_type === "date" ? "date" : field.field_type === "number" || field.field_type === "currency" ? "number" : "text"}
                              placeholder={field.placeholder ?? (hasMasterSource ? `Search or create ${field.label}` : field.label)}
                              {...registerProps}
                              value={currentValue}
                              onChange={(event) => handleFieldChange(field.field_key, event.target.value)}
                            />
                            {hasMasterSource && <datalist id={datalistId}>{options.map((option, index) => <option key={`${source}:${field.id}:datalist:${option.value}:${index}`} value={isPendingSurveyOption(option as PendingSurveyOption) ? option.label : option.value}>{option.secondaryLabel ?? option.label}</option>)}</datalist>}
                            {showPhoneActions && currentValue && (
                              <PhoneActions
                                phone={currentValue}
                                entityType={field.field_key === "doctor_phone" ? "Doctor" : "Retailer"}
                                entityName={field.field_key === "doctor_phone" ? fieldValueToString(values.new_dr_name) : fieldValueToString(values.retail_name)}
                                compact
                              />
                            )}
                            {field.field_key === "hospital_clinic_name" && matchedOption?.raw?.phone && !isPendingSurveyOption(matchedOption) && (
                              <PhoneActions
                                phone={String(matchedOption.raw.phone ?? "")}
                                entityType="Hospital"
                                entityName={matchedOption.label}
                                compact
                              />
                            )}
                          </div>
                        )}
                        {field.placeholder && <p className="mt-1 text-xs text-slate-400">{field.placeholder}</p>}
                        {pendingSelection ? <p className="mt-1 text-xs font-semibold text-amber-600">Pending approval</p> : hasMasterSource && matchedOption?.secondaryLabel && <p className="mt-1 text-xs text-slate-500">{matchedOption.secondaryLabel}</p>}
                        {hasMasterSource && !matchedOption && currentValue.length > 2 && <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-brand-700"><Plus size={12} /> New master record will be created/updated on save if mapped.</p>}
                        {REQUEST_BUTTONS[field.field_key] && (
                          <div className="mt-2 space-y-2">
                            <Button
                              type="button"
                              variant="secondary"
                              className="h-8 px-3 text-xs font-bold"
                              onClick={() => {
                                const config = REQUEST_BUTTONS[field.field_key];
                                if (!config) return;
                                setRequestModal({ ...config, fieldKey: field.field_key, initialName: currentValue });
                              }}
                            >
                              {REQUEST_BUTTONS[field.field_key].button}
                            </Button>
                            {requestResults[field.field_key] ? (
                              <p className="text-xs font-semibold text-emerald-700">
                                {requestResults[field.field_key].kind === "requested" ? `Request submitted: ${requestResults[field.field_key].label}` : `Existing master selected: ${requestResults[field.field_key].label}`}
                              </p>
                            ) : null}
                          </div>
                        )}
                        {fieldError && <p className="mt-1 text-xs font-bold text-rose-600">{field.label} is required</p>}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}

        {!locked && (
          <div className="sticky bottom-4 z-10 hidden justify-end gap-2 rounded-2xl border border-white/70 bg-white/90 p-3 shadow-soft backdrop-blur md:flex">
            <Button type="button" variant="secondary" onClick={() => form.reset()}><RotateCcw size={16} /> Clear</Button>
            <Button type="button" variant="secondary" onClick={() => submit(false)}><Save size={16} /> Save Draft</Button>
            <Button type="button" onClick={() => submit(true)}><Send size={16} /> Submit Entry</Button>
          </div>
        )}
      </form>

      <SurveyMasterRequestModal
        config={requestModal}
        optionsBySource={optionsBySource}
        onClose={() => setRequestModal(null)}
        onRequestSubmitted={handleRequestSubmitted}
        onUseExisting={(match, fieldKey) => {
          setRequestResults((current) => ({ ...current, [fieldKey]: { kind: "existing", label: match.label } }));
        }}
      />
    </>
  );
}
