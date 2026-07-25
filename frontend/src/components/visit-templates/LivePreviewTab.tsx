"use client";

import { useMemo, useState } from "react";
import { ConfiguredField } from "@/components/retailer-visits/ConfiguredField";
import { SectionCard } from "@/components/retailer-visits/SectionCard";
import { PreviewFrame } from "@/components/shared/PreviewFrame";
import { useVisitMasterOptionsBySource } from "@/lib/visitFieldOptionsSource";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

/** Mirrors the Survey Template Builder's TemplatePreview philosophy exactly: the preview
 * renders through the real runtime field component (ConfiguredField, the same one the actual
 * Retailer Visit workspace uses) locked/disabled, rather than a separate mock renderer, so what
 * an admin sees here is guaranteed to match production. */
export function LivePreviewTab({ template }: { template: VisitTemplateDetail }) {
  const enabledSections = useMemo(() => [...template.sections].filter((section) => section.is_enabled).sort((a, b) => a.sort_order - b.sort_order), [template.sections]);
  const optionsBySource = useVisitMasterOptionsBySource();
  const [draft, setDraft] = useState<Record<string, unknown>>({});

  const totalFields = enabledSections.reduce((count, section) => count + section.fields.length, 0);

  return (
    <PreviewFrame stats={`${enabledSections.length} sections enabled, ${totalFields} fields configured`}>
      <div className="space-y-3">
        {!enabledSections.length && <p className="p-3 text-sm text-slate-500">No sections are enabled. Enable sections in the Sections tab to preview the workspace.</p>}
        {enabledSections.map((section) => (
          <SectionCard key={section.id} section={section}>
            <div className="grid gap-3 sm:grid-cols-2">
              {[...section.fields]
                .filter((field) => field.visible)
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((field) => (
                  <ConfiguredField
                    key={field.id}
                    field={field}
                    value={draft[field.field_key] ?? field.default_value ?? null}
                    onChange={(value) => setDraft((current) => ({ ...current, [field.field_key]: value }))}
                    options={optionsBySource[field.options_source]}
                    disabled
                  />
                ))}
              {!section.fields.length && <p className="text-sm text-slate-400 sm:col-span-2">No fields configured for this section yet.</p>}
            </div>
          </SectionCard>
        ))}
      </div>
    </PreviewFrame>
  );
}
