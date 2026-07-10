"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { OPTION_SOURCE_LABELS, TEMPLATE_SECTIONS } from "@/lib/templatePresentation";
import { FieldTypeSelector } from "./FieldTypeSelector";
import { FieldMappingSelector } from "./FieldMappingSelector";
import type { OptionsSource, TemplateField } from "@/types/template";

const sources: OptionsSource[] = ["static", "retailer_master", "competitor_master", "doctor_master", "hospital_master", "speciality_master", "degree_master", "territory_master"];

function normalizeStaticOptions(raw: string) {
  const items = raw
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? items : undefined;
}

export function FieldEditorDrawer({ open, field, onClose, onSave }: { open: boolean; field?: Partial<TemplateField>; onClose: () => void; onSave: (field: Partial<TemplateField>) => void }) {
  const [confirmDisable, setConfirmDisable] = useState<Partial<TemplateField>>();
  const staticOptionsText = useMemo(() => Array.isArray(field?.options_json) ? field?.options_json.map((item) => String(item)).join("\n") : "", [field?.options_json]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-xl overflow-y-auto bg-white shadow-soft">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 p-5 backdrop-blur">
          <div>
            <h2 className="text-xl font-black text-brand-900">{field?.id ? "Edit Field" : "Add Field"}</h2>
            <p className="muted-copy">Update how this field appears in the actual survey form.</p>
          </div>
          <Button variant="ghost" onClick={onClose}><X size={18} /></Button>
        </div>

        <form
          className="space-y-5 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            const fd = new FormData(event.currentTarget);
            const nextField: Partial<TemplateField> = {
              label: String(fd.get("label") || "").trim(),
              field_key: String(fd.get("field_key") || "").trim(),
              field_type: fd.get("field_type") as TemplateField["field_type"],
              required: fd.get("required") === "on",
              sort_order: Number(fd.get("sort_order") || field?.sort_order || 1),
              section: String(fd.get("section") || "Retail Outlet"),
              placeholder: String(fd.get("placeholder") || "").trim(),
              options_source: fd.get("options_source") as OptionsSource,
              auto_master_mapping: String(fd.get("mapping") || "").trim(),
              is_active: fd.get("is_active") === "on",
              options_json: fd.get("options_source") === "static" ? normalizeStaticOptions(String(fd.get("static_options") || "")) : undefined,
            };

            if (nextField.required && nextField.is_active === false) {
              setConfirmDisable(nextField);
              return;
            }
            onSave(nextField);
          }}
        >
          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <h3 className="mb-3 font-black text-brand-900">Field Setup</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div><label>Field Label</label><input name="label" defaultValue={field?.label ?? ""} placeholder="Retail Name" required /></div>
              <div><label>Field Key</label><input name="field_key" defaultValue={field?.field_key ?? ""} placeholder="retail_name" required /></div>
              <div>
                <label>Section</label>
                <select name="section" defaultValue={field?.section ?? "Retail Outlet"}>
                  {TEMPLATE_SECTIONS.map((section) => <option key={section} value={section}>{section}</option>)}
                </select>
              </div>
              <div><label>Field Type</label><FieldTypeSelector name="field_type" value={field?.field_type ?? "text"} onChange={() => undefined} /></div>
              <div><label>Sort Order</label><input name="sort_order" type="number" min="1" defaultValue={field?.sort_order ?? 1} required /></div>
              <div><label>Placeholder</label><input name="placeholder" defaultValue={field?.placeholder ?? ""} placeholder="Shown to field staff while typing" /></div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <h3 className="mb-3 font-black text-brand-900">Data Source</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label>Dropdown Source</label>
                <select name="options_source" defaultValue={field?.options_source ?? "static"}>
                  {sources.map((source) => <option key={source} value={source}>{OPTION_SOURCE_LABELS[source]}</option>)}
                </select>
              </div>
              <div><label>Auto Master Mapping</label><FieldMappingSelector name="mapping" value={field?.auto_master_mapping} onChange={() => undefined} /></div>
              <div className="md:col-span-2">
                <label>Static Options</label>
                <textarea name="static_options" defaultValue={staticOptionsText} placeholder="One option per line for static dropdowns" rows={4} />
                <p className="mt-1 text-xs text-slate-500">Used only when the dropdown source is set to Manual options.</p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-100 bg-white p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-3 text-sm font-bold normal-case tracking-normal"><input type="checkbox" name="required" defaultChecked={field?.required ?? false} className="size-5" /> Required</label>
              <label className="flex items-center gap-3 text-sm font-bold normal-case tracking-normal"><input type="checkbox" name="is_active" defaultChecked={field?.is_active ?? true} className="size-5" /> Enabled</label>
            </div>
          </section>

          <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button>Save Changes</Button>
          </div>
        </form>
      </aside>

      <ConfirmDialog
        open={Boolean(confirmDisable)}
        title="Disable a required field?"
        description="This field is marked as required. If you disable it, it will no longer appear in new survey forms. Existing survey entries will keep their historical values."
        confirmLabel="Disable Field"
        tone="danger"
        onCancel={() => setConfirmDisable(undefined)}
        onConfirm={() => {
          if (confirmDisable) onSave(confirmDisable);
          setConfirmDisable(undefined);
        }}
      />
    </div>
  );
}
