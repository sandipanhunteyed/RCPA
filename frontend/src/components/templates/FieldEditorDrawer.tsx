"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldTypeSelector } from "./FieldTypeSelector";
import { FieldMappingSelector } from "./FieldMappingSelector";
import type { OptionsSource, TemplateField } from "@/types/template";

const sources: OptionsSource[] = ["static", "retailer_master", "competitor_master", "doctor_master", "hospital_master", "speciality_master", "degree_master", "territory_master"];
const sections = ["Retail Outlet", "Competitor Pricing", "Doctor Details", "Hospital Details", "Remarks", "Survey"];

export function FieldEditorDrawer({ open, field, onClose, onSave }: { open: boolean; field?: Partial<TemplateField>; onClose: () => void; onSave: (field: Partial<TemplateField>) => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-xl overflow-y-auto bg-white shadow-soft">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 p-5 backdrop-blur"><div><h2 className="text-xl font-black text-brand-900">{field?.id ? "Edit Field" : "Add Field"}</h2><p className="muted-copy">Configure the form field exactly as field staff will see it.</p></div><Button variant="ghost" onClick={onClose}><X size={18} /></Button></div>
        <form className="space-y-5 p-5" onSubmit={(event) => {
          event.preventDefault();
          const fd = new FormData(event.currentTarget);
          onSave({
            label: String(fd.get("label")),
            field_key: String(fd.get("field_key")),
            field_type: fd.get("field_type") as TemplateField["field_type"],
            required: fd.get("required") === "on",
            sort_order: Number(fd.get("sort_order") || field?.sort_order || 0),
            section: String(fd.get("section") || "Survey"),
            placeholder: String(fd.get("placeholder") || ""),
            options_source: fd.get("options_source") as OptionsSource,
            auto_master_mapping: String(fd.get("mapping") || ""),
            is_active: fd.get("is_active") === "on"
          });
        }}>
          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><h3 className="mb-3 font-black text-brand-900">Field Identity</h3><div className="grid gap-3 md:grid-cols-2"><div><label>Field Key</label><input name="field_key" defaultValue={field?.field_key ?? ""} placeholder="retail_name" required /></div><div><label>Label</label><input name="label" defaultValue={field?.label ?? ""} placeholder="Retail Name" required /></div><div><label>Section</label><select name="section" defaultValue={field?.section ?? "Survey"}>{sections.map((section) => <option key={section} value={section}>{section}</option>)}</select></div><div><label>Sort Order</label><input name="sort_order" type="number" defaultValue={field?.sort_order ?? 0} /></div><div className="md:col-span-2"><label>Placeholder / Help Text</label><input name="placeholder" defaultValue={field?.placeholder ?? ""} placeholder="Type to search master or create new" /></div></div></section>
          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><h3 className="mb-3 font-black text-brand-900">Behavior</h3><div className="grid gap-3 md:grid-cols-2"><div><label>Type</label><FieldTypeSelector name="field_type" value={field?.field_type ?? "text"} onChange={() => undefined} /></div><div><label>Dropdown Source</label><select name="options_source" defaultValue={field?.options_source ?? "static"}>{sources.map((source) => <option key={source} value={source}>{source.replaceAll("_", " ")}</option>)}</select></div><div className="md:col-span-2"><label>Auto Master Mapping</label><FieldMappingSelector name="mapping" value={field?.auto_master_mapping} onChange={() => undefined} /></div></div></section>
          <section className="rounded-2xl border border-slate-100 bg-white p-4"><div className="grid gap-3 sm:grid-cols-2"><label className="flex items-center gap-3 text-sm font-bold normal-case tracking-normal"><input type="checkbox" name="required" defaultChecked={field?.required ?? false} className="size-5" /> Required field</label><label className="flex items-center gap-3 text-sm font-bold normal-case tracking-normal"><input type="checkbox" name="is_active" defaultChecked={field?.is_active ?? true} className="size-5" /> Enabled</label></div></section>
          <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Save Field</Button></div>
        </form>
      </aside>
    </div>
  );
}
