"use client";

import { ArrowDown, ArrowUp, Copy, GripVertical, Layers3, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/dialog";
import { FieldEditorDrawer } from "./FieldEditorDrawer";
import { TemplatePreview } from "./TemplatePreview";
import type { SurveyTemplate, TemplateField } from "@/types/template";

export function TemplateBuilder({ template, onCreateField, onUpdateField, onDeleteField, onReorderFields }: { template?: SurveyTemplate; onCreateField: (values: Partial<TemplateField>) => void; onUpdateField: (id: string, values: Partial<TemplateField>) => void; onDeleteField: (id: string) => void; onReorderFields: (fields: TemplateField[]) => void }) {
  const [field, setField] = useState<Partial<TemplateField>>();
  const [deleteId, setDeleteId] = useState<string>();
  const [dragId, setDragId] = useState<string>();
  const fields = useMemo(() => [...(template?.fields ?? [])].sort((a, b) => a.sort_order - b.sort_order), [template]);
  const groups = useMemo(() => fields.reduce<Record<string, TemplateField[]>>((acc, item) => ({ ...acc, [item.section ?? "Survey"]: [...(acc[item.section ?? "Survey"] ?? []), item] }), {}), [fields]);
  if (!template) return <Card className="p-10 text-center"><div className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Layers3 size={22} /></div><h2 className="mt-4 font-black text-brand-900">Select a product template</h2><p className="muted-copy mt-1">Choose a product to configure dynamic RCPA fields.</p></Card>;
  function reorder(next: TemplateField[]) { onReorderFields(next.map((item, idx) => ({ ...item, sort_order: idx + 1 }))); }
  function move(index: number, direction: -1 | 1) { const next = [...fields]; const target = index + direction; if (target < 0 || target >= next.length) return; [next[index], next[target]] = [next[target], next[index]]; reorder(next); }
  function dropOn(targetId: string) { if (!dragId || dragId === targetId) return; const next = [...fields]; const from = next.findIndex((item) => item.id === dragId); const to = next.findIndex((item) => item.id === targetId); if (from < 0 || to < 0) return; const [item] = next.splice(from, 1); next.splice(to, 0, item); setDragId(undefined); reorder(next); }
  return (
    <div className="grid gap-5 xl:grid-cols-[460px_1fr]">
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 bg-gradient-to-r from-brand-50 to-white p-5">
          <div className="flex items-start justify-between gap-3"><div><div className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-black text-brand-700 shadow-sm"><Layers3 size={14} /> Template Builder</div><h2 className="mt-3 text-xl font-black text-brand-900">{template.name}</h2><p className="muted-copy">{fields.length} fields across {Object.keys(groups).length} sections.</p></div><Button onClick={() => setField({ sort_order: fields.length + 1, is_active: true, section: "Retail Outlet", options_source: "static", field_type: "text" })}><Plus size={16} /> Field</Button></div>
          <div className="mt-4 flex gap-2"><Button variant="secondary"><Copy size={15} /> Clone</Button><Button variant="secondary">Version History</Button></div>
        </div>
        <div className="max-h-[72vh] space-y-4 overflow-y-auto p-4">
          {Object.entries(groups).map(([section, items]) => <div key={section}><div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-black text-brand-900">{section}</h3><Badge>{items.length} fields</Badge></div><div className="space-y-2">{items.map((item) => { const index = fields.findIndex((fieldItem) => fieldItem.id === item.id); return <div key={item.id} draggable onDragStart={() => setDragId(item.id)} onDragOver={(event) => event.preventDefault()} onDrop={() => dropOn(item.id)} className="group flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 transition hover:border-brand-200 hover:shadow-sm"><button onClick={() => setField(item)} className="flex flex-1 items-center gap-3 text-left"><GripVertical size={16} className="text-slate-400" /><div className="min-w-0 flex-1"><p className="truncate font-black text-slate-900">{item.label}</p><p className="truncate text-xs font-semibold text-slate-500">{item.field_type} - {item.auto_master_mapping || "manual"} - {item.required ? "required" : "optional"}</p></div><Badge tone={item.is_active ? "green" : "slate"}>{item.is_active ? "Enabled" : "Off"}</Badge></button><Button variant="ghost" onClick={() => move(index, -1)}><ArrowUp size={14} /></Button><Button variant="ghost" onClick={() => move(index, 1)}><ArrowDown size={14} /></Button><Button variant="ghost" onClick={() => setDeleteId(item.id)}><Trash2 size={14} /></Button></div>; })}</div></div>)}
        </div>
      </Card>
      <TemplatePreview fields={fields} />
      <FieldEditorDrawer open={Boolean(field)} field={field} onClose={() => setField(undefined)} onSave={(values) => { field?.id ? onUpdateField(field.id, values) : onCreateField(values); setField(undefined); }} />
      <ConfirmDialog open={Boolean(deleteId)} title="Delete field?" description="The field will be disabled for future submissions but historical values remain intact." confirmLabel="Delete" tone="danger" onCancel={() => setDeleteId(undefined)} onConfirm={() => { if (deleteId) onDeleteField(deleteId); setDeleteId(undefined); }} />
    </div>
  );
}

