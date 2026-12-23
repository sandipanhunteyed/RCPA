"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

type TemplateSummary = {
  id: string;
  name: string;
  visit_type?: string;
  is_default?: boolean;
  is_active?: boolean;
};

type TemplateField = {
  id: string;
  field_key: string;
  label: string;
  field_type: string;
  is_required?: boolean;
  is_enabled?: boolean;
  is_system?: boolean;
  placeholder?: string | null;
  help_text?: string | null;
  options?: unknown;
};

type TemplateSection = {
  id: string;
  section_key: string;
  title: string;
  is_enabled?: boolean;
  fields?: TemplateField[];
};

type TemplateDetail = {
  id: string;
  name: string;
  sections?: TemplateSection[];
};

export function CustomTemplateFields({
  visitType,
  value,
  onChange,
}: {
  visitType: "doctor" | "stockist" | "retailer";
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const listQ = useQuery({
    queryKey: ["visit-templates", visitType],
    queryFn: () => api<{ items: TemplateSummary[] }>(`/visit-templates?visit_type=${visitType}&size=20`),
  });

  const activeTemplate = useMemo(() => {
    const items = listQ.data?.items ?? [];
    return items.find((t) => t.is_default && t.is_active) ?? items.find((t) => t.is_active) ?? items[0];
  }, [listQ.data?.items]);

  const detailQ = useQuery({
    queryKey: ["visit-template-detail", activeTemplate?.id],
    queryFn: () => api<TemplateDetail>(`/visit-templates/${activeTemplate!.id}`),
    enabled: Boolean(activeTemplate?.id),
  });

  const customFields = useMemo(() => {
    const sections = (detailQ.data?.sections ?? []).filter((s) => s.is_enabled !== false);
    const out: TemplateField[] = [];
    for (const s of sections) {
      for (const f of s.fields ?? []) {
        if (f.is_enabled !== false && !f.is_system) {
          out.push(f);
        }
      }
    }
    return out;
  }, [detailQ.data?.sections]);

  if (customFields.length === 0) return null;

  const setField = (key: string, v: unknown) => {
    onChange({ ...value, [key]: v });
  };

  return (
    <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
        Template Fields ({detailQ.data?.name})
      </div>
      {customFields.map((f) => {
        const cur = value[f.field_key];
        const opts = Array.isArray(f.options)
          ? f.options.map((o) => (typeof o === "string" ? o : String((o as { label?: string; value?: string })?.label ?? (o as { value?: string })?.value ?? "")))
          : [];
        return (
          <div key={f.id}>
            <label className="text-xs font-semibold text-slate-600">
              {f.label} {f.is_required ? "*" : ""}
            </label>
            {f.field_type === "textarea" ? (
              <textarea
                rows={2}
                required={Boolean(f.is_required)}
                placeholder={f.placeholder || ""}
                value={String(cur ?? "")}
                onChange={(e) => setField(f.field_key, e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
              />
            ) : f.field_type === "select" || f.field_type === "dropdown" ? (
              <select
                required={Boolean(f.is_required)}
                value={String(cur ?? "")}
                onChange={(e) => setField(f.field_key, e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="">Select...</option>
                {opts.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            ) : f.field_type === "checkbox" || f.field_type === "boolean" ? (
              <label className="mt-1 flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(cur)}
                  onChange={(e) => setField(f.field_key, e.target.checked)}
                />
                {f.help_text || "Yes"}
              </label>
            ) : (
              <input
                type={f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : "text"}
                required={Boolean(f.is_required)}
                placeholder={f.placeholder || ""}
                value={String(cur ?? "")}
                onChange={(e) => setField(f.field_key, e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
