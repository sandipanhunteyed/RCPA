"use client";

import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { FieldEditorDrawer } from "./FieldEditorDrawer";
import { TemplatePreview } from "./TemplatePreview";
import type { SurveyTemplate, TemplateField } from "@/types/template";

export function TemplateBuilder({ template, onCreateField, onUpdateField, onDeleteField, onReorderFields }: { template?: SurveyTemplate; onCreateField: (values: Partial<TemplateField>) => void; onUpdateField: (id: string, values: Partial<TemplateField>) => void; onDeleteField: (id: string) => void; onReorderFields: (fields: TemplateField[]) => void }) {
  const [field, setField] = useState<Partial<TemplateField>>();
  const [deleteId, setDeleteId] = useState<string>();
  if (!template) return <Card className="p-8 text-center text-slate-500">Select a product/template to begin.</Card>;
  const fields = [...template.fields].sort((a, b) => a.sort_order - b.sort_order);
  function move(index: number, direction: -1 | 1) {
    const next = [...fields];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onReorderFields(next.map((item, idx) => ({ ...item, sort_order: idx + 1 })));
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[420px_1fr]">
      <Card className="p-4">
        <div className="mb-4 flex items-center justify-between"><h2 className="font-bold text-brand-900">{template.name}</h2><Button onClick={() => setField({ sort_order: fields.length + 1, is_active: true, section: "Survey", options_source: "static", field_type: "text" })}><Plus size={16} /> Field</Button></div>
        <div className="space-y-2">
          {fields.map((item, index) => (
            <div key={item.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 hover:border-brand-200">
              <button onClick={() => setField(item)} className="flex flex-1 items-center gap-3 text-left">
                <GripVertical size={16} className="text-slate-400" />
                <div className="flex-1"><p className="font-semibold">{item.label}</p><p className="text-xs text-slate-500">{item.field_type} - {item.auto_master_mapping || "manual"}</p></div>
                <span className="text-xs text-slate-400">#{item.sort_order}</span>
              </button>
              <Button variant="ghost" onClick={() => move(index, -1)}><ArrowUp size={14} /></Button>
              <Button variant="ghost" onClick={() => move(index, 1)}><ArrowDown size={14} /></Button>
              <Button variant="ghost" onClick={() => setDeleteId(item.id)}><Trash2 size={14} /></Button>
            </div>
          ))}
        </div>
      </Card>
      <div><h2 className="mb-3 font-bold text-brand-900">Live Preview</h2><TemplatePreview fields={fields} /></div>
      <FieldEditorDrawer open={Boolean(field)} field={field} onClose={() => setField(undefined)} onSave={(values) => { field?.id ? onUpdateField(field.id, values) : onCreateField(values); setField(undefined); }} />
      <ConfirmDialog open={Boolean(deleteId)} title="Delete field?" description="The field will be disabled for future submissions but historical values remain intact." confirmLabel="Delete" tone="danger" onCancel={() => setDeleteId(undefined)} onConfirm={() => { if (deleteId) onDeleteField(deleteId); setDeleteId(undefined); }} />
    </div>
  );
}