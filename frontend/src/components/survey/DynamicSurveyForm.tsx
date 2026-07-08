"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useQueries } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { Page, MasterRecord } from "@/types/master";
import type { DynamicFormProps } from "@/types/survey";
import type { OptionsSource } from "@/types/template";

const sourceEndpoint: Partial<Record<OptionsSource, string>> = {
  retailer_master: "/retailers",
  competitor_master: "/competitors",
  doctor_master: "/doctors",
  hospital_master: "/hospitals",
  speciality_master: "/specialities",
  degree_master: "/degrees",
  territory_master: "/territories"
};

export function DynamicSurveyForm({ fields, initialValues, locked, onSave }: DynamicFormProps) {
  const [draftSavedAt, setDraftSavedAt] = useState<Date>();
  const form = useForm<Record<string, unknown>>({ defaultValues: initialValues ?? {}, mode: "onChange" });
  const [online, setOnline] = useState(true);
  const activeFields = useMemo(() => fields.filter((f) => f.is_active).sort((a, b) => a.sort_order - b.sort_order), [fields]);
  const grouped = useMemo(() => activeFields.reduce<Record<string, typeof fields>>((acc, field) => {
    const section = field.section ?? "Survey";
    acc[section] = [...(acc[section] ?? []), field];
    return acc;
  }, {}), [activeFields, fields]);
  const dropdownSources = Array.from(new Set(activeFields.map((field) => field.options_source).filter((source) => sourceEndpoint[source])));
  const optionQueries = useQueries({
    queries: dropdownSources.map((source) => ({ queryKey: ["options", source], queryFn: () => api<Page<MasterRecord>>(`${sourceEndpoint[source]}?size=200`) }))
  });
  const optionsBySource = Object.fromEntries(dropdownSources.map((source, index) => [source, optionQueries[index]?.data?.items ?? []])) as Record<string, MasterRecord[]>;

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
      const t = setTimeout(() => {
        localStorage.setItem("rcpa-autosave", JSON.stringify(value));
        setDraftSavedAt(new Date());
      }, 600);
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

  const completed = activeFields.filter((field) => Boolean(form.watch(field.field_key))).length;
  const completion = Math.round((completed / Math.max(activeFields.length, 1)) * 100);

  return (
    <form className="space-y-4" onSubmit={(event) => event.preventDefault()}>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900">
        <span className="font-semibold">Completion {completion}%</span>
        <span>{draftSavedAt ? `Draft saved ${draftSavedAt.toLocaleTimeString()}` : "Draft autosave ready"}</span>
        <span className={online ? "text-emerald-700" : "text-rose-700"}>{online ? "Online" : "Offline"}</span>
      </div>
      {Object.entries(grouped).map(([section, sectionFields]) => (
        <section key={section} className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-bold text-brand-900">{section}</h3>
            <span className="rounded-full bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">{sectionFields.filter((f) => form.watch(f.field_key)).length}/{sectionFields.length}</span>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {sectionFields.map((field) => {
              const fieldError = form.formState.errors[field.field_key];
              const options = field.options_json && Array.isArray(field.options_json) ? field.options_json.map((item) => ({ id: String(item), name: String(item) })) : optionsBySource[field.options_source] ?? [];
              return (
                <div key={field.id} className={field.field_type === "textarea" ? "md:col-span-2" : ""}>
                  <label>{field.label}{field.required ? " *" : ""}</label>
                  {field.field_type === "textarea" ? <textarea disabled={locked} placeholder={field.placeholder} {...form.register(field.field_key, { required: field.required })} /> : field.field_type === "boolean" ? <input disabled={locked} type="checkbox" className="mt-2 size-5" {...form.register(field.field_key)} /> : field.field_type === "dropdown" || field.field_type === "multi_select" ? <select disabled={locked} multiple={field.field_type === "multi_select"} {...form.register(field.field_key, { required: field.required })}><option value="">Select {field.label}</option>{options.map((option) => <option key={String(option.id)} value={String(option.name)}>{String(option.name)}</option>)}</select> : <input disabled={locked} type={field.field_type === "date" ? "date" : field.field_type === "number" || field.field_type === "currency" ? "number" : "text"} placeholder={field.placeholder} {...form.register(field.field_key, { required: field.required })} />}
                  {fieldError && <p className="mt-1 text-xs font-medium text-rose-600">{field.label} is required</p>}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {!locked && <div className="hidden justify-end gap-2 md:flex"><Button variant="secondary" onClick={() => submit(false)}>Save Draft</Button><Button onClick={() => submit(true)}>Submit Entry</Button></div>}
    </form>
  );
}