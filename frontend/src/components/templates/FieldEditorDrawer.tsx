"use client";

import { Button } from "@/components/ui/button";
import { FieldTypeSelector } from "./FieldTypeSelector";
import { FieldMappingSelector } from "./FieldMappingSelector";
import type { OptionsSource, TemplateField } from "@/types/template";

const sources: OptionsSource[] = ["static", "retailer_master", "competitor_master", "doctor_master", "hospital_master", "speciality_master", "degree_master", "territory_master"];

export function FieldEditorDrawer({ open, field, onClose, onSave }: { open: boolean; field?: Partial<TemplateField>; onClose: () => void; onSave: (field: Partial<TemplateField>) => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 bg-slate-900/30">
      <aside className="ml-auto h-full w-full max-w-lg overflow-y-auto bg-white p-5 shadow-soft">
        <h2 className="text-xl font-bold text-brand-900">{field?.id ? "Edit Field" : "Add Field"}</h2>
        <form className="mt-5 space-y-4" onSubmit={(event) => {
          event.preventDefault();
          const fd = new FormData(event.currentTarget);
          onSave({
            label: String(fd.get("label")),
            field_key: String(fd.get("field_key")),
            field_type: fd.get("field_type") as TemplateField["field_type"],
            required: fd.get("required") === "on",
            sort_order: Number(fd.get("sort_order") || field?.sort_order || 0),
            section: String(fd.get("section") || "Survey"),
            options_source: fd.get("options_source") as OptionsSource,
            auto_master_mapping: String(fd.get("mapping") || ""),
            is_active: fd.get("is_active") === "on"
          });
        }}>
          <div><label>Field Key</label><input name="field_key" defaultValue={field?.field_key ?? ""} required /></div>
          <div><label>Label</label><input name="label" defaultValue={field?.label ?? ""} required /></div>
          <div><label>Section</label><input name="section" defaultValue={field?.section ?? "Survey"} /></div>
          <div><label>Sort Order</label><input name="sort_order" type="number" defaultValue={field?.sort_order ?? 0} /></div>
          <div><label>Type</label><FieldTypeSelector name="field_type" value={field?.field_type ?? "text"} onChange={() => undefined} /></div>
          <div><label>Dropdown Source</label><select name="options_source" defaultValue={field?.options_source ?? "static"}>{sources.map((source) => <option key={source} value={source}>{source}</option>)}</select></div>
          <div><label>Auto Master Mapping</label><FieldMappingSelector name="mapping" value={field?.auto_master_mapping} onChange={() => undefined} /></div>
          <label className="flex items-center gap-2 text-sm normal-case tracking-normal"><input type="checkbox" name="required" defaultChecked={field?.required ?? false} className="size-4" /> Required</label>
          <label className="flex items-center gap-2 text-sm normal-case tracking-normal"><input type="checkbox" name="is_active" defaultChecked={field?.is_active ?? true} className="size-4" /> Enabled</label>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Save</Button></div>
        </form>
      </aside>
    </div>
  );
}