"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Layers3, PencilLine, Plus, Power, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { getAvailableSections, getFieldSummary, groupTemplateFields, normalizeSectionName } from "@/lib/templatePresentation";
import type { SurveyTemplate, TemplateField } from "@/types/template";
import { FieldEditorDrawer } from "./FieldEditorDrawer";
import { TemplatePreview } from "./TemplatePreview";

export function TemplateBuilder({
  template,
  onCreateField,
  onUpdateField,
  onDeleteField,
  onDuplicateField,
  onReorderFields,
}: {
  template?: SurveyTemplate;
  onCreateField: (values: Partial<TemplateField>) => Promise<void> | void;
  onUpdateField: (id: string, values: Partial<TemplateField>) => Promise<void> | void;
  onDeleteField: (id: string) => Promise<void> | void;
  onDuplicateField: (field: TemplateField) => Promise<void> | void;
  onReorderFields: (fields: TemplateField[]) => Promise<void> | void;
}) {
  const [field, setField] = useState<Partial<TemplateField>>();
  const [deleteField, setDeleteField] = useState<TemplateField>();
  const [disableField, setDisableField] = useState<TemplateField>();
  const [activeSection, setActiveSection] = useState<string>("Retail Outlet");

  const fields = useMemo(() => [...(template?.fields ?? [])].sort((a, b) => a.sort_order - b.sort_order), [template]);
  const grouped = useMemo(() => groupTemplateFields(fields), [fields]);
  const visibleSections = useMemo(() => getAvailableSections(fields).filter((section) => grouped[section]?.length), [fields, grouped]);
  const sectionFields = grouped[activeSection] ?? [];
  const activeCount = fields.filter((item) => item.is_active).length;
  const requiredCount = fields.filter((item) => item.is_active && item.required).length;

  useEffect(() => {
    if (!visibleSections.some((section) => section === activeSection)) {
      setActiveSection(visibleSections[0] ?? "Retail Outlet");
    }
  }, [activeSection, visibleSections]);

  if (!template) {
    return <Card className="p-10 text-center"><div className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Layers3 size={22} /></div><h2 className="mt-4 font-black text-brand-900">Select a product template</h2><p className="muted-copy mt-1">Choose a product and template to manage section-wise survey fields.</p></Card>;
  }

  function reorder(next: TemplateField[]) {
    void onReorderFields(next.map((item, idx) => ({ ...item, sort_order: idx + 1 })));
  }

  function move(currentField: TemplateField, direction: -1 | 1) {
    const index = fields.findIndex((item) => item.id === currentField.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= fields.length) return;
    const next = [...fields];
    [next[index], next[target]] = [next[target], next[index]];
    reorder(next);
  }

  function saveField(values: Partial<TemplateField>) {
    const trimmedKey = String(values.field_key ?? "").trim();
    const duplicate = fields.find((item) => item.field_key === trimmedKey && item.id !== field?.id);
    if (!trimmedKey) {
      toast({ title: "Field key is required", tone: "error" });
      return;
    }
    if (duplicate) {
      toast({ title: "Field key must be unique inside the template", tone: "error" });
      return;
    }
    if (!String(values.label ?? "").trim()) {
      toast({ title: "Field label is required", tone: "error" });
      return;
    }
    if (Number.isNaN(Number(values.sort_order))) {
      toast({ title: "Sort order must be a number", tone: "error" });
      return;
    }
    const normalizedSection = normalizeSectionName(String(values.section ?? activeSection), getAvailableSections(fields));
    if (!normalizedSection) {
      toast({ title: "Section name is required", tone: "error" });
      return;
    }
    const payload = { ...values, section: normalizedSection };
    if (field?.id) {
      void onUpdateField(field.id, payload);
    } else {
      void onCreateField(payload);
    }
    setField(undefined);
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[520px_1fr]">
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 bg-gradient-to-r from-brand-50 to-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-black text-brand-700 shadow-sm"><Layers3 size={14} /> Template Builder</div>
              <h2 className="mt-3 text-xl font-black text-brand-900">{template.name}</h2>
              <p className="muted-copy">{activeCount} visible fields, {requiredCount} required, target {template.target_count} rows.</p>
            </div>
            <Button onClick={() => setField({ sort_order: fields.length + 1, is_active: true, section: activeSection, options_source: "static", field_type: "text" })}><Plus size={16} /> Add Field</Button>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            {visibleSections.map((section) => {
              const items = grouped[section] ?? [];
              const enabled = items.filter((item) => item.is_active).length;
              return (
                <button
                  key={section}
                  onClick={() => setActiveSection(section)}
                  className={`rounded-2xl border px-4 py-3 text-left transition ${activeSection === section ? "border-brand-200 bg-white shadow-sm" : "border-slate-100 bg-slate-50 hover:bg-white"}`}
                >
                  <p className="font-black text-brand-900">{section}</p>
                  <p className="text-xs font-semibold text-slate-500">{enabled} visible of {items.length}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-b border-slate-100 px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-brand-900">{activeSection}</h3>
              <p className="text-sm text-slate-500">Showing only the fields in this section for easier editing.</p>
            </div>
            <Badge>{sectionFields.filter((item) => item.is_active).length}/{sectionFields.length} visible</Badge>
          </div>
        </div>

        <div className="max-h-[72vh] space-y-3 overflow-y-auto p-4">
          {sectionFields.length === 0 && <Card className="p-6 text-sm text-slate-500">No fields in this section yet.</Card>}
          {sectionFields.map((item) => {
            const summary = getFieldSummary(item);
            return (
              <div key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-black text-slate-900">{item.label}</h4>
                      <Badge tone={item.required ? "amber" : "slate"}>{item.required ? "Required" : "Optional"}</Badge>
                      <Badge tone={item.is_active ? "green" : "slate"}>{item.is_active ? "Enabled" : "Disabled"}</Badge>
                    </div>
                    <div className="mt-2 grid gap-1 text-sm text-slate-600">
                      <p><span className="font-bold text-slate-700">Field type:</span> {item.field_type}</p>
                      <p><span className="font-bold text-slate-700">Section:</span> {summary.section}</p>
                      <p><span className="font-bold text-slate-700">Dropdown source:</span> {summary.sourceLabel}</p>
                      <p><span className="font-bold text-slate-700">Saved value:</span> {summary.savedValueLabel}</p>
                      <p><span className="font-bold text-slate-700">Display value:</span> {summary.displayValueLabel}</p>
                      <p><span className="font-bold text-slate-700">Secondary display:</span> {summary.secondaryDisplayLabel}</p>
                      <p><span className="font-bold text-slate-700">Auto master mapping:</span> {summary.mappingLabel}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => setField(item)}><PencilLine size={15} /> Edit</Button>
                    <Button variant="secondary" onClick={() => void onDuplicateField(item)}><Copy size={15} /> Duplicate</Button>
                    <Button variant="secondary" onClick={() => move(item, -1)}><ArrowUp size={15} /> Move Up</Button>
                    <Button variant="secondary" onClick={() => move(item, 1)}><ArrowDown size={15} /> Move Down</Button>
                    <Button variant="secondary" onClick={() => item.required ? void onUpdateField(item.id, { required: false }) : void onUpdateField(item.id, { required: true })}>{item.required ? "Optional" : "Required"}</Button>
                    <Button variant="secondary" onClick={() => item.is_active ? setDisableField(item) : void onUpdateField(item.id, { is_active: true })}><Power size={15} /> {item.is_active ? "Disable" : "Enable"}</Button>
                    <Button variant="danger" onClick={() => setDeleteField(item)}><Trash2 size={15} /> Delete</Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <TemplatePreview fields={fields} />

      <FieldEditorDrawer open={Boolean(field)} field={field} sections={getAvailableSections(fields)} onClose={() => setField(undefined)} onSave={saveField} />
      <ConfirmDialog
        open={Boolean(deleteField)}
        title="Delete this field?"
        description="Existing survey entries may still keep historical values, but this field will not appear in new forms."
        confirmLabel="Delete Field"
        tone="danger"
        onCancel={() => setDeleteField(undefined)}
        onConfirm={() => {
          if (deleteField) void onDeleteField(deleteField.id);
          setDeleteField(undefined);
        }}
      />
      <ConfirmDialog
        open={Boolean(disableField)}
        title="Disable this field?"
        description="Disabled fields disappear from the live preview and from new survey forms, while historical values remain unchanged."
        confirmLabel="Disable Field"
        tone="danger"
        onCancel={() => setDisableField(undefined)}
        onConfirm={() => {
          if (disableField) void onUpdateField(disableField.id, { is_active: false });
          setDisableField(undefined);
        }}
      />
    </div>
  );
}
