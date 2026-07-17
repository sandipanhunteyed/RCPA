"use client";



import { useEffect, useMemo, useState } from "react";

import { useForm } from "react-hook-form";

import { useQueries } from "@tanstack/react-query";

import { AlertTriangle, CheckCircle2, ChevronDown, Circle, Cloud, CloudOff, Plus, RotateCcw, Save, Send, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";

import { Badge } from "@/components/ui/badge";

import { PhoneActions } from "@/components/ui/PhoneActions";
import { SurveyMasterRequestModal, type SurveyRequestModalConfig } from "@/components/survey/SurveyMasterRequestModal";

import { api, pageUrl } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";

import { buildMasterOption, dedupeMasterOptions, getMasterSourceConfig, type MasterOption } from "@/lib/masterSourceRegistry";

import { groupTemplateFields, resolveFieldOptionsSource } from "@/lib/templatePresentation";

import type { Page, MasterRecord } from "@/types/master";

import type { DynamicFormProps } from "@/types/survey";
import type { MasterRequestDetail } from "@/types/masterRequest";

import type { OptionsSource } from "@/types/template";



function fieldValueToString(value: unknown) {

  if (value === undefined || value === null) return "";

  if (typeof value === "string") return value;

  return String(value);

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



  function findOption(source: OptionsSource, rawValue: unknown) {

    const value = fieldValueToString(rawValue).trim().toLowerCase();

    if (!value) return undefined;

    return (optionsBySource[source] ?? []).find((option) => {

      const built = buildMasterOption(source, option);

      return built.value.trim().toLowerCase() === value || built.label.trim().toLowerCase() === value;

    });

  }



  const doctorNameField = useMemo(() => activeFields.find((field) => field.auto_master_mapping === "doctor.name" || field.field_key === "new_dr_name"), [activeFields]);

  const watchedDoctorName = form.watch(doctorNameField?.field_key ?? "");

  const selectedDoctor = useMemo(() => {

    if (!doctorNameField) return undefined;

    return findOption("doctor_master", watchedDoctorName);

  }, [doctorNameField, optionsBySource.doctor_master, watchedDoctorName]);



  function applyMasterAutofill(fieldKey: string, rawValue: unknown) {

    const field = activeFields.find((item) => item.field_key === fieldKey);

    if (!field) return;

    const source = resolveFieldOptionsSource(field);

    const option = findOption(source, rawValue);

    if (!option) return;



    if (source === "retailer_master") {

      setIfPresent("retail_contact_no", option.phone);

      const territory = territoryOptions.find((item) => item.id === option.territory_id);

      setIfPresent("area", territory ? buildMasterOption("territory_master", territory).value : option.area);

      return;

    }



    if (source === "competitor_master") {

      const suffix = field.field_key.match(/(\d+)/)?.[1] ?? field.auto_master_mapping?.match(/competitor\.(\d+)/)?.[1];

      if (suffix) {

        setIfPresent(`mrp_${suffix}`, option.mrp ?? "");

      }

      return;

    }



    if (source === "doctor_master") {

      const speciality = specialityOptions.find((item) => item.id === option.speciality_id);

      const degree = degreeOptions.find((item) => item.id === option.degree_id);

      const hospital = hospitalOptions.find((item) => item.id === option.hospital_id);

      const territory = territoryOptions.find((item) => item.id === option.territory_id);

      setIfPresent(field.field_key, option.name);

      setIfPresent("doctor_code", option.doctor_code);

      setIfPresent("doctor_phone", option.phone);

      setIfPresent("speciality", speciality?.name);

      setIfPresent("degree", degree?.name);

      setIfPresent("hospital_clinic_name", hospital?.name);

      setIfPresent("area", territory ? buildMasterOption("territory_master", territory).value : option.area);

      return;

    }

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

    const value = String(values[field.field_key] ?? "").trim().toLowerCase();

    const options = optionsBySource[source] ?? [];

    return value.length > 2 && options.some((option) => {

      const built = buildMasterOption(source, option);

      return built.value.toLowerCase() === value || built.label.toLowerCase() === value;

    });

  });

  return (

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

                  const sourceOptions = sourceConfig.apiEndpoint ? (optionsBySource[source] ?? []) : [];

                  const currentValue = fieldValueToString(values[field.field_key]);

                  const masterOptions = appendCurrentOption(source, sourceOptions, currentValue);

                  const builtOptions = masterOptions.map((option) => buildMasterOption(source, option));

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

                  const matchedOption = hasMasterSource ? builtOptions.find((option) => option.value.toLowerCase() === currentValue.toLowerCase() || option.label.toLowerCase() === currentValue.toLowerCase()) : undefined;

                  const selectedExistingDoctor = Boolean(selectedDoctor && (field.field_key === "doctor_code" || field.field_key === "doctor_phone"));

                  const registerProps = form.register(field.field_key, {

                    required: field.required,

                    onChange: (event) => applyMasterAutofill(field.field_key, event?.target?.value),

                  });

                  const showPhoneActions = field.field_key === "doctor_phone" || field.field_key === "retail_contact_no";

                  return (

                    <div key={field.id} className={field.field_type === "textarea" ? "md:col-span-2" : ""}>

                      <div className="mb-1 flex items-center justify-between gap-2">

                        <label>{field.label}{field.required ? " *" : ""}</label>

                        {hasMasterSource && currentValue && <span className={`text-[11px] font-bold ${matchedOption ? "text-emerald-600" : "text-amber-600"}`}>{matchedOption ? "Master match" : "Create new allowed"}</span>}

                      </div>

                      {field.field_type === "textarea" ? (

                        <textarea disabled={locked} placeholder={field.placeholder ?? "Add remarks"} {...registerProps} />

                      ) : field.field_type === "boolean" ? (

                        <label className="mt-2 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-bold normal-case tracking-normal text-slate-700"><input disabled={locked} type="checkbox" className="size-5" {...registerProps} /> Yes / completed</label>

                      ) : field.field_type === "dropdown" || field.field_type === "multi_select" ? (

                        <select disabled={locked} multiple={field.field_type === "multi_select"} {...registerProps}><option value="">Select {field.label}</option>{options.map((option) => <option key={`${field.id}-${option.value}`} value={option.value}>{option.secondaryLabel ? `${option.label}  -  ${option.secondaryLabel}` : option.label}</option>)}</select>

                      ) : (

                        <div className="space-y-2">

                          <input disabled={locked} readOnly={selectedExistingDoctor} list={hasMasterSource ? datalistId : undefined} type={field.field_type === "date" ? "date" : field.field_type === "number" || field.field_type === "currency" ? "number" : "text"} placeholder={field.placeholder ?? (hasMasterSource ? `Search or create ${field.label}` : field.label)} {...registerProps} />

                          {hasMasterSource && <datalist id={datalistId}>{options.map((option, index) => <option key={`${source}:${field.id}:datalist:${option.value}:${index}`} value={option.value}>{option.secondaryLabel ?? option.label}</option>)}</datalist>}

                          {showPhoneActions && currentValue && (

                            <PhoneActions

                              phone={currentValue}

                              entityType={field.field_key === "doctor_phone" ? "Doctor" : "Retailer"}

                              entityName={field.field_key === "doctor_phone" ? fieldValueToString(values.new_dr_name) : fieldValueToString(values.retail_name)}

                              compact

                            />

                          )}

                          {field.field_key === "hospital_clinic_name" && matchedOption?.raw?.phone && (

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

                      {hasMasterSource && matchedOption?.secondaryLabel && <p className="mt-1 text-xs text-slate-500">{matchedOption.secondaryLabel}</p>}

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

  );

}

