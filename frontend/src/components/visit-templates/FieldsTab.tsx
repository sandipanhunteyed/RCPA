"use client";

import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { TabBar } from "@/components/shared/TabBar";
import { VisitFieldEditorDrawer } from "@/components/visit-templates/VisitFieldEditorDrawer";
import { createVisitTemplateField, deleteVisitTemplateField, reorderVisitTemplateFields } from "@/lib/visitTemplateApi";
import { VISIT_FIELD_TYPE_OPTIONS } from "@/lib/visitFieldOptionsSource";
import type { VisitTemplateDetail, VisitTemplateField } from "@/types/visitTemplate";

function fieldTypeLabel(type: string) {
  return VISIT_FIELD_TYPE_OPTIONS.find((option) => option.key === type)?.label ?? type;
}

function nextFieldKey(baseKey: string, existingKeys: Set<string>) {
  const stripped = baseKey.replace(/_copy(_\d+)?$/, "");
  let attempt = `${stripped}_copy`;
  let counter = 2;
  while (existingKeys.has(attempt)) {
    attempt = `${stripped}_copy_${counter}`;
    counter += 1;
  }
  return attempt;
}

export function FieldsTab({ template }: { template: VisitTemplateDetail }) {
  const qc = useQueryClient();
  const sections = useMemo(() => [...template.sections].sort((a, b) => a.sort_order - b.sort_order), [template.sections]);
  const [activeSectionId, setActiveSectionId] = useState(sections[0]?.id ?? "");
  const activeSection = sections.find((section) => section.id === activeSectionId) ?? sections[0];
  const fields = useMemo(() => [...(activeSection?.fields ?? [])].sort((a, b) => a.sort_order - b.sort_order), [activeSection]);

  const [editing, setEditing] = useState<VisitTemplateField | undefined>(undefined);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VisitTemplateField | undefined>(undefined);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", template.id] });
    qc.invalidateQueries({ queryKey: ["default-visit-template"] });
  };

  const reorder = useMutation({
    mutationFn: (next: VisitTemplateField[]) => reorderVisitTemplateFields(template.id, next.map((field, index) => ({ field_id: field.id, sort_order: index + 1 }))),
    onSuccess: invalidate,
    onError: (error) => toast({ title: "Could not reorder fields", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const duplicate = useMutation({
    mutationFn: (source: VisitTemplateField) => {
      const existingKeys = new Set(fields.map((item) => item.field_key));
      return createVisitTemplateField(template.id, activeSection!.id, {
        field_key: nextFieldKey(source.field_key, existingKeys),
        label: `${source.label} (Copy)`,
        field_type: source.field_type,
        placeholder: source.placeholder,
        help_text: source.help_text,
        default_value: source.default_value,
        required: source.required,
        visible: source.visible,
        readonly: source.readonly,
        options_source: source.options_source,
        options_json: source.options_json,
        validation_json: source.validation_json,
      });
    },
    onSuccess: () => {
      invalidate();
      toast({ title: "Field duplicated", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not duplicate the field", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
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

  function move(fieldId: string, direction: -1 | 1) {
    const index = fields.findIndex((item) => item.id === fieldId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= fields.length) return;
    const next = [...fields];
    [next[index], next[target]] = [next[target], next[index]];
    reorder.mutate(next);
  }

  if (!sections.length) {
    return <p className="text-sm text-slate-500">This template has no sections yet.</p>;
  }

  return (
    <div className="space-y-4">
      <TabBar items={sections.map((section) => ({ key: section.id, label: section.label, badge: String(section.fields.length) }))} activeKey={activeSection?.id ?? ""} onChange={setActiveSectionId} />

      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Fields configured for the &quot;{activeSection?.label}&quot; section.</p>
        <Button
          type="button"
          onClick={() => {
            setEditing(undefined);
            setDrawerOpen(true);
          }}
        >
          <Plus size={15} /> Add Field
        </Button>
      </div>

      {!fields.length && <p className="text-sm text-slate-400">No fields configured for this section yet. Core identity fields are always shown to field staff regardless.</p>}

      <div className="space-y-3">
        {fields.map((field, index) => (
          <Card key={field.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-black text-brand-900">{field.label}</p>
                <p className="font-mono text-xs text-slate-400">{field.field_key}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone="slate">{fieldTypeLabel(field.field_type)}</Badge>
                  <Badge tone={field.required ? "amber" : "slate"}>{field.required ? "Required" : "Optional"}</Badge>
                  <Badge tone={field.visible ? "green" : "slate"}>{field.visible ? "Visible" : "Hidden"}</Badge>
                  {field.readonly && <Badge tone="slate">Readonly</Badge>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="ghost" disabled={index === 0} onClick={() => move(field.id, -1)} aria-label={`Move ${field.label} up`}>
                  <ArrowUp size={15} />
                </Button>
                <Button type="button" variant="ghost" disabled={index === fields.length - 1} onClick={() => move(field.id, 1)} aria-label={`Move ${field.label} down`}>
                  <ArrowDown size={15} />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEditing(field);
                    setDrawerOpen(true);
                  }}
                >
                  <Pencil size={14} /> Edit
                </Button>
                <Button type="button" variant="secondary" disabled={duplicate.isPending} onClick={() => duplicate.mutate(field)}>
                  <Copy size={14} /> Duplicate
                </Button>
                <Button type="button" variant="danger" onClick={() => setDeleteTarget(field)}>
                  <Trash2 size={14} /> Delete
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {activeSection && (
        <VisitFieldEditorDrawer
          open={drawerOpen}
          templateId={template.id}
          sectionId={activeSection.id}
          field={editing}
          onClose={() => setDrawerOpen(false)}
        />
      )}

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
