"use client";

import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { VisitFieldEditorDrawer } from "@/components/visit-templates/VisitFieldEditorDrawer";
import { createVisitTemplateField, deleteVisitTemplateField } from "@/lib/visitTemplateApi";
import { recommendedFieldsFor } from "@/lib/visitFieldPresets";
import type { VisitOptionsSource, VisitSectionKey, VisitTemplateDetail, VisitTemplateField } from "@/types/visitTemplate";

/** Presets whose recommended field is itself a lookup need to know which master feeds the
 * dropdown -- every other preset is a plain value type with no options source. */
const PRESET_OPTIONS_SOURCE: Partial<Record<string, VisitOptionsSource>> = {
  practice_location_id: "practice_locations",
};

export function RecommendedFieldsChecklist({ template, sectionKey }: { template: VisitTemplateDetail; sectionKey: VisitSectionKey }) {
  const qc = useQueryClient();
  const section = template.sections.find((item) => item.section_key === sectionKey);
  const presets = useMemo(() => recommendedFieldsFor(sectionKey), [sectionKey]);
  const presetKeys = useMemo(() => new Set(presets.map((preset) => preset.key)), [presets]);
  const fields = useMemo(() => [...(section?.fields ?? [])].sort((a, b) => a.sort_order - b.sort_order), [section]);
  const customFields = useMemo(() => fields.filter((field) => !presetKeys.has(field.field_key)), [fields, presetKeys]);

  const [editing, setEditing] = useState<VisitTemplateField | undefined>(undefined);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VisitTemplateField | undefined>(undefined);
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", template.id] });
    qc.invalidateQueries({ queryKey: ["default-visit-template"] });
  };

  const enable = useMutation({
    mutationFn: (preset: (typeof presets)[number]) =>
      createVisitTemplateField(template.id, section!.id, {
        field_key: preset.key,
        label: preset.label,
        field_type: preset.fieldType,
        required: false,
        visible: true,
        options_source: PRESET_OPTIONS_SOURCE[preset.key],
      }),
    onMutate: (preset) => setPendingKey(preset.key),
    onSuccess: invalidate,
    onError: (error) => toast({ title: "Could not enable this field", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
    onSettled: () => setPendingKey(null),
  });

  const disable = useMutation({
    mutationFn: (field: VisitTemplateField) => deleteVisitTemplateField(field.id),
    onMutate: (field) => setPendingKey(field.field_key),
    onSuccess: invalidate,
    onError: (error) => toast({ title: "Could not disable this field", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
    onSettled: () => setPendingKey(null),
  });

  const remove = useMutation({
    mutationFn: (fieldId: string) => deleteVisitTemplateField(fieldId),
    onSuccess: () => {
      invalidate();
      toast({ title: "Field deleted", tone: "success" });
      setDeleteTarget(undefined);
    },
    onError: (error) => toast({ title: "Could not delete the field", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  if (!section) {
    return <p className="text-sm text-slate-500">This template does not have this section enabled yet. Enable it under Visit Sections first.</p>;
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-black text-brand-900">Recommended Fields</p>
        <p className="text-xs text-slate-500">Turn on the columns field staff should fill in for this section. Core fields are always included.</p>
      </div>

      <div className="space-y-2">
        {presets.map((preset) => {
          const existing = fields.find((field) => field.field_key === preset.key);
          const checked = preset.locked || Boolean(existing);
          const busy = pendingKey === preset.key;
          return (
            <label
              key={preset.key}
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 ${preset.locked ? "border-slate-100 bg-slate-50" : "border-slate-200 bg-white"}`}
            >
              <span className="flex items-center gap-2.5">
                <span className={`flex size-5 items-center justify-center rounded-md border text-white ${checked ? "border-brand-600 bg-brand-600" : "border-slate-300 bg-white"}`}>
                  {checked && <Check size={13} />}
                </span>
                <span className="text-sm font-bold text-slate-800">{preset.label}</span>
                {preset.locked && (
                  <Badge tone="slate">
                    <Lock size={11} className="mr-1 inline" /> Always included
                  </Badge>
                )}
              </span>
              {!preset.locked && (
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={checked}
                  disabled={busy}
                  onChange={() => (existing ? disable.mutate(existing) : enable.mutate(preset))}
                />
              )}
              {!preset.locked && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => (existing ? disable.mutate(existing) : enable.mutate(preset))}
                >
                  {busy ? "Saving..." : checked ? "Remove" : "Add"}
                </Button>
              )}
            </label>
          );
        })}
      </div>

      <div className="border-t border-slate-100 pt-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-black text-brand-900">Custom Fields</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setEditing(undefined);
              setDrawerOpen(true);
            }}
          >
            <Plus size={14} /> Add Custom Field
          </Button>
        </div>

        {!customFields.length ? (
          <p className="mt-2 text-xs text-slate-400">No custom fields yet. Use this for anything beyond the recommended list above.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {customFields.map((field) => (
              <div key={field.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
                <div>
                  <p className="text-sm font-bold text-slate-800">{field.label}</p>
                  <p className="font-mono text-[11px] text-slate-400">{field.field_key}</p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setEditing(field);
                      setDrawerOpen(true);
                    }}
                  >
                    <Pencil size={14} />
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setDeleteTarget(field)}>
                    <Trash2 size={14} className="text-red-600" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <VisitFieldEditorDrawer open={drawerOpen} templateId={template.id} sectionId={section.id} field={editing} onClose={() => setDrawerOpen(false)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete field?"
        description={`"${deleteTarget?.label}" will be permanently removed from this template. Any values field staff already entered against it are preserved on submitted visits.`}
        confirmLabel="Delete"
        tone="danger"
        onCancel={() => setDeleteTarget(undefined)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
      />
    </div>
  );
}
