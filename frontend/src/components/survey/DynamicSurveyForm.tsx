"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useQueries } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronDown, Circle, Cloud, CloudOff, Plus, RotateCcw, Save, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import type { Page, MasterRecord } from "@/types/master";
import type { DynamicFormProps } from "@/types/survey";
import type { OptionsSource, TemplateField } from "@/types/template";

const sourceEndpoint: Partial<Record<OptionsSource, string>> = {
  retailer_master: "/retailers",
  competitor_master: "/competitors",
  doctor_master: "/doctors",
  hospital_master: "/hospitals",
  speciality_master: "/specialities",
  degree_master: "/degrees",
  territory_master: "/territories"
};

const preferredOrder = ["Retail Outlet", "Competitor Pricing", "Doctor Details", "Hospital Details", "Remarks", "Survey"];

function sectionName(field: TemplateField) {
  const text = `${field.section ?? ""} ${field.field_key} ${field.label}`.toLowerCase();
  if (text.includes("retail") || text.includes("area") || text.includes("territory")) return "Retail Outlet";
  if (text.includes("competitor") || text.includes("mrp") || text.includes("price")) return "Competitor Pricing";
  if (text.includes("doctor") || text.includes("dr") || text.includes("speciality") || text.includes("degree")) return "Doctor Details";
  if (text.includes("hospital") || text.includes("clinic")) return "Hospital Details";
  if (text.includes("remark") || text.includes("note")) return "Remarks";
  return field.section ?? "Survey";
}

function fieldValueToString(value: unknown) {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  return String(value);
}

export function DynamicSurveyForm({ fields, initialValues, locked, onSave }: DynamicFormProps) {
  const [draftSavedAt, setDraftSavedAt] = useState<Date>();
  const [savingState, setSavingState] = useState<"ready" | "saving" | "saved">("ready");
  const [online, setOnline] = useState(true);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const form = useForm<Record<string, unknown>>({ defaultValues: initialValues ?? {}, mode: "onChange" });
  const activeFields = useMemo(() => fields.filter((f) => f.is_active).sort((a, b) => a.sort_order - b.sort_order), [fields]);
  const grouped = useMemo(() => {
    const groups = activeFields.reduce<Record<string, TemplateField[]>>((acc, field) => {
      const section = sectionName(field);
      acc[section] = [...(acc[section] ?? []), field];
      return acc;
    }, {});
    return Object.fromEntries(Object.entries(groups).sort(([a], [b]) => (preferredOrder.indexOf(a) === -1 ? 99 : preferredOrder.indexOf(a)) - (preferredOrder.indexOf(b) === -1 ? 99 : preferredOrder.indexOf(b))));
  }, [activeFields]);
  const dropdownSources = Array.from(new Set(activeFields.map((field) => field.options_source).filter((source) => sourceEndpoint[source])));
  const optionQueries = useQueries({ queries: dropdownSources.map((source) => ({ queryKey: ["options", source], queryFn: () => api<Page<MasterRecord>>(`${sourceEndpoint[source]}?size=200`) })) });
  const optionsBySource = Object.fromEntries(dropdownSources.map((source, index) => [source, optionQueries[index]?.data?.items ?? []])) as Record<string, MasterRecord[]>;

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
    const value = String(values[field.field_key] ?? "").trim().toLowerCase();
    const options = optionsBySource[field.options_source] ?? [];
    return value.length > 2 && options.some((option) => String(option.name).toLowerCase() === value);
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
                  const sourceOptions = optionsBySource[field.options_source] ?? [];
                  const staticOptions = field.options_json && Array.isArray(field.options_json) ? field.options_json.map((item) => ({ id: String(item), name: String(item) })) : [];
                  const options = staticOptions.length ? staticOptions : sourceOptions;
                  const datalistId = `${field.id}-options`;
                  const hasMasterSource = Boolean(sourceEndpoint[field.options_source]);
                  const currentValue = fieldValueToString(values[field.field_key]);
                  const exactMatch = hasMasterSource && options.some((option) => String(option.name).toLowerCase() === currentValue.toLowerCase());
                  return (
                    <div key={field.id} className={field.field_type === "textarea" ? "md:col-span-2" : ""}>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label>{field.label}{field.required ? " *" : ""}</label>
                        {hasMasterSource && currentValue && <span className={`text-[11px] font-bold ${exactMatch ? "text-emerald-600" : "text-amber-600"}`}>{exactMatch ? "Master match" : "Create new allowed"}</span>}
                      </div>
                      {field.field_type === "textarea" ? (
                        <textarea disabled={locked} placeholder={field.placeholder ?? "Add remarks"} {...form.register(field.field_key, { required: field.required })} />
                      ) : field.field_type === "boolean" ? (
                        <label className="mt-2 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-bold normal-case tracking-normal text-slate-700"><input disabled={locked} type="checkbox" className="size-5" {...form.register(field.field_key)} /> Yes / completed</label>
                      ) : field.field_type === "dropdown" || field.field_type === "multi_select" ? (
                        <select disabled={locked} multiple={field.field_type === "multi_select"} {...form.register(field.field_key, { required: field.required })}><option value="">Select {field.label}</option>{options.map((option) => <option key={String(option.id)} value={String(option.name)}>{String(option.name)}</option>)}</select>
                      ) : (
                        <>
                          <input disabled={locked} list={hasMasterSource ? datalistId : undefined} type={field.field_type === "date" ? "date" : field.field_type === "number" || field.field_type === "currency" ? "number" : "text"} placeholder={field.placeholder ?? (hasMasterSource ? `Search or create ${field.label}` : field.label)} {...form.register(field.field_key, { required: field.required })} />
                          {hasMasterSource && <datalist id={datalistId}>{options.map((option) => <option key={String(option.id)} value={String(option.name)} />)}</datalist>}
                        </>
                      )}
                      {field.placeholder && <p className="mt-1 text-xs text-slate-400">{field.placeholder}</p>}
                      {hasMasterSource && !exactMatch && currentValue.length > 2 && <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-brand-700"><Plus size={12} /> New master record will be created/updated on save if mapped.</p>}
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

