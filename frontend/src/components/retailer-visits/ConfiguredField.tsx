"use client";

import { useId } from "react";
import type { VisitTemplateField } from "@/types/visitTemplate";

export type FieldOption = { value: string; label: string };

type ConfiguredFieldProps = {
  field: VisitTemplateField;
  value: unknown;
  onChange: (value: unknown) => void;
  options?: FieldOption[];
  disabled?: boolean;
  error?: string;
};

function staticOptions(field: VisitTemplateField): FieldOption[] {
  if (Array.isArray(field.options_json)) {
    return (field.options_json as unknown[]).map((item) => {
      if (item && typeof item === "object" && "value" in (item as Record<string, unknown>)) {
        const record = item as Record<string, unknown>;
        return { value: String(record.value), label: String(record.label ?? record.value) };
      }
      return { value: String(item), label: String(item) };
    });
  }
  return [];
}

export function ConfiguredField({ field, value, onChange, options, disabled, error }: ConfiguredFieldProps) {
  const inputId = useId();
  const isDisabled = disabled || field.readonly;
  const labelText = field.label || field.field_key;
  const resolvedOptions = options && options.length ? options : staticOptions(field);

  const describedById = field.help_text ? `${inputId}-help` : undefined;

  if (field.field_type === "attachment") {
    return (
      <div className="space-y-1">
        <span className="block text-xs font-bold uppercase tracking-wide text-slate-500">{labelText}</span>
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm text-slate-500">Attachments are not available yet. This capability arrives in a later phase.</p>
      </div>
    );
  }

  if (field.field_type === "gps") {
    return (
      <div className="space-y-1">
        <span className="block text-xs font-bold uppercase tracking-wide text-slate-500">{labelText}</span>
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">{value ? String(value) : "Not captured"}</p>
      </div>
    );
  }

  return (
    <label className="block space-y-1" htmlFor={inputId}>
      <span className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-slate-500">
        {labelText}
        {field.required && (
          <span aria-hidden="true" className="text-rose-500">*</span>
        )}
        {field.required && <span className="sr-only">(required)</span>}
      </span>

      {field.field_type === "textarea" && (
        <textarea
          id={inputId}
          className="min-h-20 w-full"
          placeholder={field.placeholder ?? undefined}
          value={typeof value === "string" ? value : ""}
          disabled={isDisabled}
          aria-describedby={describedById}
          aria-required={field.required}
          onChange={(event) => onChange(event.target.value)}
        />
      )}

      {field.field_type === "checkbox" && (
        <span className="flex items-center gap-2">
          <input id={inputId} type="checkbox" checked={Boolean(value)} disabled={isDisabled} onChange={(event) => onChange(event.target.checked)} />
          <span className="text-sm text-slate-600">{field.placeholder ?? "Yes"}</span>
        </span>
      )}

      {field.field_type === "select" && (
        <select id={inputId} value={typeof value === "string" ? value : ""} disabled={isDisabled} aria-describedby={describedById} onChange={(event) => onChange(event.target.value || null)}>
          <option value="">{field.placeholder ?? "Select..."}</option>
          {resolvedOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}

      {field.field_type === "multiselect" && (
        <div className="space-y-1 rounded-lg border border-slate-200 p-2">
          {resolvedOptions.map((option) => {
            const selected = Array.isArray(value) ? (value as string[]).includes(option.value) : false;
            return (
              <label key={option.value} className="flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={selected}
                  disabled={isDisabled}
                  onChange={(event) => {
                    const current = Array.isArray(value) ? [...(value as string[])] : [];
                    onChange(event.target.checked ? [...current, option.value] : current.filter((item) => item !== option.value));
                  }}
                />
                {option.label}
              </label>
            );
          })}
          {!resolvedOptions.length && <p className="text-xs text-slate-400">No options configured.</p>}
        </div>
      )}

      {field.field_type === "radio" && (
        <div className="flex flex-wrap gap-3">
          {resolvedOptions.map((option) => (
            <label key={option.value} className="flex items-center gap-1.5 text-sm text-slate-600">
              <input type="radio" name={inputId} checked={value === option.value} disabled={isDisabled} onChange={() => onChange(option.value)} />
              {option.label}
            </label>
          ))}
        </div>
      )}

      {(field.field_type === "text" || field.field_type === "date" || field.field_type === "time" || field.field_type === "datetime") && (
        <input
          id={inputId}
          type={field.field_type === "datetime" ? "datetime-local" : field.field_type}
          className="w-full"
          placeholder={field.placeholder ?? undefined}
          value={typeof value === "string" ? value : ""}
          disabled={isDisabled}
          aria-describedby={describedById}
          aria-required={field.required}
          onChange={(event) => onChange(event.target.value)}
        />
      )}

      {(field.field_type === "number" || field.field_type === "decimal" || field.field_type === "currency") && (
        <div className="relative">
          {field.field_type === "currency" && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">₹</span>}
          <input
            id={inputId}
            type="number"
            step={field.field_type === "number" ? 1 : 0.01}
            className={field.field_type === "currency" ? "w-full pl-7" : "w-full"}
            placeholder={field.placeholder ?? undefined}
            value={value === null || value === undefined ? "" : String(value)}
            disabled={isDisabled}
            aria-describedby={describedById}
            aria-required={field.required}
            onChange={(event) => onChange(event.target.value === "" ? null : Number(event.target.value))}
          />
        </div>
      )}

      {field.help_text && (
        <span id={describedById} className="block text-xs text-slate-400">
          {field.help_text}
        </span>
      )}
      {error && <span className="block text-xs font-semibold text-rose-600">{error}</span>}
    </label>
  );
}
