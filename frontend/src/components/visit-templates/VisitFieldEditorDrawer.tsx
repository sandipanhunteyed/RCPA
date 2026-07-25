"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { SlideOverDrawer } from "@/components/shared/SlideOverDrawer";
import { TypeSelector } from "@/components/shared/TypeSelector";
import { createVisitTemplateField, updateVisitTemplateField, type VisitTemplateFieldPayload } from "@/lib/visitTemplateApi";
import { VISIT_FIELD_TYPE_OPTIONS, VISIT_OPTIONS_SOURCE_OPTIONS, fieldTypeUsesOptions } from "@/lib/visitFieldOptionsSource";
import type { VisitFieldType, VisitOptionsSource, VisitTemplateField } from "@/types/visitTemplate";

type StaticOption = { value: string; label: string };

function parseStaticOptions(text: string): StaticOption[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [value, label] = line.split("|").map((part) => part.trim());
      return { value: value || line, label: label || value || line };
    });
}

function formatStaticOptions(options: unknown): string {
  if (!Array.isArray(options)) return "";
  return options
    .map((item) => {
      if (item && typeof item === "object" && "value" in (item as Record<string, unknown>)) {
        const record = item as Record<string, unknown>;
        const value = String(record.value);
        const label = record.label !== undefined ? String(record.label) : value;
        return label === value ? value : `${value}|${label}`;
      }
      return String(item);
    })
    .join("\n");
}

export function VisitFieldEditorDrawer({
  open,
  templateId,
  sectionId,
  field,
  onClose,
}: {
  open: boolean;
  templateId: string;
  sectionId: string;
  field?: VisitTemplateField;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const isEdit = Boolean(field);

  const [fieldKey, setFieldKey] = useState("");
  const [label, setLabel] = useState("");
  const [fieldType, setFieldType] = useState<VisitFieldType>("text");
  const [placeholder, setPlaceholder] = useState("");
  const [helpText, setHelpText] = useState("");
  const [defaultValue, setDefaultValue] = useState("");
  const [required, setRequired] = useState(false);
  const [visible, setVisible] = useState(true);
  const [readOnly, setReadOnly] = useState(false);
  const [optionsSource, setOptionsSource] = useState<VisitOptionsSource>("static");
  const [staticOptionsText, setStaticOptionsText] = useState("");
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [minimumLength, setMinimumLength] = useState("");
  const [maximumLength, setMaximumLength] = useState("");
  const [regex, setRegex] = useState("");

  useEffect(() => {
    if (!open) return;
    setFieldKey(field?.field_key ?? "");
    setLabel(field?.label ?? "");
    setFieldType(field?.field_type ?? "text");
    setPlaceholder(field?.placeholder ?? "");
    setHelpText(field?.help_text ?? "");
    setDefaultValue(field?.default_value === null || field?.default_value === undefined ? "" : String(field.default_value));
    setRequired(field?.required ?? false);
    setVisible(field?.visible ?? true);
    setReadOnly(field?.readonly ?? false);
    setOptionsSource(field?.options_source ?? "static");
    setStaticOptionsText(formatStaticOptions(field?.options_json));
    setMinimum(field?.validation_json?.minimum !== undefined && field?.validation_json?.minimum !== null ? String(field.validation_json.minimum) : "");
    setMaximum(field?.validation_json?.maximum !== undefined && field?.validation_json?.maximum !== null ? String(field.validation_json.maximum) : "");
    setMinimumLength(field?.validation_json?.minimum_length !== undefined && field?.validation_json?.minimum_length !== null ? String(field.validation_json.minimum_length) : "");
    setMaximumLength(field?.validation_json?.maximum_length !== undefined && field?.validation_json?.maximum_length !== null ? String(field.validation_json.maximum_length) : "");
    setRegex(field?.validation_json?.regex ?? "");
  }, [open, field]);

  const usesOptions = fieldTypeUsesOptions(fieldType);

  function buildPayload(): VisitTemplateFieldPayload & { field_key: string; label: string } {
    const validation_json =
      minimum || maximum || minimumLength || maximumLength || regex
        ? {
            minimum: minimum ? Number(minimum) : undefined,
            maximum: maximum ? Number(maximum) : undefined,
            minimum_length: minimumLength ? Number(minimumLength) : undefined,
            maximum_length: maximumLength ? Number(maximumLength) : undefined,
            regex: regex || undefined,
          }
        : null;

    return {
      field_key: fieldKey.trim(),
      label: label.trim(),
      field_type: fieldType,
      placeholder: placeholder.trim() || null,
      help_text: helpText.trim() || null,
      default_value: defaultValue.trim() || null,
      required,
      visible,
      readonly: readOnly,
      options_source: optionsSource,
      options_json: optionsSource === "static" && usesOptions ? parseStaticOptions(staticOptionsText) : null,
      validation_json,
    };
  }

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", templateId] });
    qc.invalidateQueries({ queryKey: ["default-visit-template"] });
  };

  const save = useMutation({
    mutationFn: () => (isEdit ? updateVisitTemplateField(field!.id, buildPayload()) : createVisitTemplateField(templateId, sectionId, buildPayload())),
    onSuccess: () => {
      invalidate();
      toast({ title: isEdit ? "Field updated" : "Field added", tone: "success" });
      onClose();
    },
    onError: (error) => toast({ title: "Could not save the field", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const canSave = fieldKey.trim().length > 0 && label.trim().length > 0;

  return (
    <SlideOverDrawer
      open={open}
      title={isEdit ? `Edit "${field?.label}"` : "Add Field"}
      description="Configure how this field behaves in the Retailer Visit workspace."
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={!canSave || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving..." : "Save Field"}
          </Button>
        </div>
      }
    >
      <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
        <h4 className="mb-3 font-black text-brand-900">Field Setup</h4>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-sm" htmlFor="field-label">
            <span className="text-xs text-slate-500">Label</span>
            <input id="field-label" value={label} onChange={(event) => setLabel(event.target.value)} />
          </label>
          <label className="block text-sm" htmlFor="field-key">
            <span className="text-xs text-slate-500">Field Key</span>
            <input id="field-key" value={fieldKey} onChange={(event) => setFieldKey(event.target.value)} disabled={isEdit} />
          </label>
          <label className="block text-sm" htmlFor="field-type">
            <span className="text-xs text-slate-500">Field Type</span>
            <TypeSelector id="field-type" value={fieldType} onChange={setFieldType} options={VISIT_FIELD_TYPE_OPTIONS} />
          </label>
          <label className="block text-sm" htmlFor="field-placeholder">
            <span className="text-xs text-slate-500">Placeholder</span>
            <input id="field-placeholder" value={placeholder} onChange={(event) => setPlaceholder(event.target.value)} />
          </label>
          <label className="block text-sm" htmlFor="field-default">
            <span className="text-xs text-slate-500">Default Value</span>
            <input id="field-default" value={defaultValue} onChange={(event) => setDefaultValue(event.target.value)} />
          </label>
          <label className="block text-sm md:col-span-2" htmlFor="field-help">
            <span className="text-xs text-slate-500">Help Text</span>
            <input id="field-help" value={helpText} onChange={(event) => setHelpText(event.target.value)} placeholder="Shown under the field to guide field staff" />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} /> Required
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} /> Visible
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={readOnly} onChange={(event) => setReadOnly(event.target.checked)} /> Readonly
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
        <h4 className="mb-3 font-black text-brand-900">Options Source</h4>
        <label className="block text-sm" htmlFor="field-options-source">
          <span className="text-xs text-slate-500">Where do the options come from?</span>
          <TypeSelector id="field-options-source" value={optionsSource} onChange={setOptionsSource} options={VISIT_OPTIONS_SOURCE_OPTIONS} />
        </label>
        {usesOptions && optionsSource === "static" && (
          <label className="mt-3 block text-sm" htmlFor="field-static-options">
            <span className="text-xs text-slate-500">Static Options (one per line, optionally "value|label")</span>
            <textarea id="field-static-options" className="min-h-24 w-full" value={staticOptionsText} onChange={(event) => setStaticOptionsText(event.target.value)} />
          </label>
        )}
        {!usesOptions && <p className="mt-2 text-xs text-slate-400">Options only apply to Dropdown, Multi-select and Radio field types.</p>}
      </section>

      <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
        <h4 className="mb-3 font-black text-brand-900">Validation</h4>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-sm" htmlFor="field-min">
            <span className="text-xs text-slate-500">Minimum</span>
            <input id="field-min" type="number" value={minimum} onChange={(event) => setMinimum(event.target.value)} />
          </label>
          <label className="block text-sm" htmlFor="field-max">
            <span className="text-xs text-slate-500">Maximum</span>
            <input id="field-max" type="number" value={maximum} onChange={(event) => setMaximum(event.target.value)} />
          </label>
          <label className="block text-sm" htmlFor="field-min-length">
            <span className="text-xs text-slate-500">Minimum Length</span>
            <input id="field-min-length" type="number" value={minimumLength} onChange={(event) => setMinimumLength(event.target.value)} />
          </label>
          <label className="block text-sm" htmlFor="field-max-length">
            <span className="text-xs text-slate-500">Maximum Length</span>
            <input id="field-max-length" type="number" value={maximumLength} onChange={(event) => setMaximumLength(event.target.value)} />
          </label>
          <label className="block text-sm md:col-span-2" htmlFor="field-regex">
            <span className="text-xs text-slate-500">Regex Pattern</span>
            <input id="field-regex" value={regex} onChange={(event) => setRegex(event.target.value)} placeholder="Optional validation pattern" />
          </label>
        </div>
      </section>
    </SlideOverDrawer>
  );
}
