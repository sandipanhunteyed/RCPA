"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { SectionFieldsManager } from "@/components/visit-templates/SectionFieldsManager";
import { reorderVisitTemplateSections, updateVisitTemplateSection } from "@/lib/visitTemplateApi";
import type { VisitSectionKey, VisitTemplateDetail, VisitTemplateSection } from "@/types/visitTemplate";

/** Sections in this map already get a dedicated, field-focused step elsewhere in the wizard
 * (Products/Competitors/Doctors/Prescription/Outcome) -- surfacing field editing here too
 * would just duplicate that UI. Sections absent from this map (Visit Context, Attachments)
 * have no other home, so this tab is where their fields get configured. */
const DEDICATED_STEP_LABEL: Partial<Record<VisitSectionKey, string>> = {
  product_observation: "Products",
  competitor_observation: "Competitors",
  doctor_references: "Doctors",
  prescription_observation: "Prescription",
  visit_outcome: "Outcome",
};

function SectionRow({ template, section, isFirst, isLast, onMove }: { template: VisitTemplateDetail; section: VisitTemplateSection; isFirst: boolean; isLast: boolean; onMove: (direction: -1 | 1) => void }) {
  const templateId = template.id;
  const qc = useQueryClient();
  const [label, setLabel] = useState(section.label);
  const [description, setDescription] = useState(section.description ?? "");
  const [icon, setIcon] = useState(section.icon ?? "");
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const dedicatedStep = DEDICATED_STEP_LABEL[section.section_key];
  useEffect(() => {
    setLabel(section.label);
    setDescription(section.description ?? "");
    setIcon(section.icon ?? "");
  }, [section.label, section.description, section.icon]);

  const dirty = label !== section.label || description !== (section.description ?? "") || icon !== (section.icon ?? "");

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", templateId] });
    qc.invalidateQueries({ queryKey: ["default-visit-template"] });
  };

  const save = useMutation({
    mutationFn: () => updateVisitTemplateSection(templateId, section.id, { label: label.trim(), description: description.trim() || null, icon: icon.trim() || null }),
    onSuccess: () => {
      invalidate();
      toast({ title: `${label} saved`, tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save section", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const toggleEnabled = useMutation({
    mutationFn: () => updateVisitTemplateSection(templateId, section.id, { is_enabled: !section.is_enabled }),
    onSuccess: () => {
      invalidate();
      toast({ title: section.is_enabled ? `${section.label} disabled` : `${section.label} enabled`, tone: "success" });
    },
    onError: (error) => toast({ title: "Could not update section", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const toggleCollapsible = useMutation({
    mutationFn: () => updateVisitTemplateSection(templateId, section.id, { is_collapsible: !section.is_collapsible }),
    onSuccess: invalidate,
    onError: (error) => toast({ title: "Could not update section", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-slate-400">{section.section_key}</span>
          <Badge tone={section.is_enabled ? "green" : "slate"}>{section.is_enabled ? "Enabled" : "Disabled"}</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" disabled={isFirst} onClick={() => onMove(-1)} aria-label={`Move ${section.label} up`}>
            <ArrowUp size={15} />
          </Button>
          <Button type="button" variant="ghost" disabled={isLast} onClick={() => onMove(1)} aria-label={`Move ${section.label} down`}>
            <ArrowDown size={15} />
          </Button>
          <Button type="button" variant="secondary" disabled={toggleEnabled.isPending} onClick={() => toggleEnabled.mutate()}>
            {section.is_enabled ? "Disable" : "Enable"}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm" htmlFor={`section-label-${section.id}`}>
          <span className="text-xs text-slate-500">Label</span>
          <input id={`section-label-${section.id}`} value={label} onChange={(event) => setLabel(event.target.value)} />
        </label>
        <label className="block text-sm" htmlFor={`section-icon-${section.id}`}>
          <span className="text-xs text-slate-500">Icon (lucide icon name, e.g. "map-pin")</span>
          <input id={`section-icon-${section.id}`} value={icon} onChange={(event) => setIcon(event.target.value)} />
        </label>
        <label className="block text-sm sm:col-span-2" htmlFor={`section-description-${section.id}`}>
          <span className="text-xs text-slate-500">Description</span>
          <input id={`section-description-${section.id}`} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Shown to field staff under the section title" />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={section.is_collapsible} disabled={toggleCollapsible.isPending} onChange={() => toggleCollapsible.mutate()} />
          Collapsible in the visit workspace
        </label>
        <Button type="button" variant="secondary" disabled={!dirty || !label.trim() || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Saving..." : "Save"}
        </Button>
      </div>

      {dedicatedStep ? (
        <p className="border-t border-slate-100 pt-3 text-xs text-slate-400">Fields for this section are configured in the &quot;{dedicatedStep}&quot; step.</p>
      ) : (
        <div className="border-t border-slate-100 pt-3">
          <button type="button" className="flex items-center gap-1.5 text-sm font-bold text-brand-700" onClick={() => setFieldsOpen((open) => !open)}>
            <ChevronDown size={16} className={`transition-transform ${fieldsOpen ? "rotate-180" : ""}`} /> {fieldsOpen ? "Hide Fields" : "Configure Fields"}
          </button>
          {fieldsOpen && (
            <div className="mt-3">
              <SectionFieldsManager template={template} sectionKey={section.section_key} />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export function SectionsTab({ template }: { template: VisitTemplateDetail }) {
  const qc = useQueryClient();
  const sections = [...template.sections].sort((a, b) => a.sort_order - b.sort_order);

  const reorder = useMutation({
    mutationFn: (next: VisitTemplateSection[]) => reorderVisitTemplateSections(template.id, next.map((section, index) => ({ section_id: section.id, sort_order: index + 1 }))),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", template.id] });
      qc.invalidateQueries({ queryKey: ["default-visit-template"] });
    },
    onError: (error) => toast({ title: "Could not reorder sections", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  function move(sectionId: string, direction: -1 | 1) {
    const index = sections.findIndex((item) => item.id === sectionId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= sections.length) return;
    const next = [...sections];
    [next[index], next[target]] = [next[target], next[index]];
    reorder.mutate(next);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">Enable, rename, describe and reorder the sections field staff see in the Retailer Visit workspace. Sections cannot be added or removed -- they are the fixed workflow steps the backend supports.</p>
      {sections.map((section, index) => (
        <SectionRow key={section.id} template={template} section={section} isFirst={index === 0} isLast={index === sections.length - 1} onMove={(direction) => move(section.id, direction)} />
      ))}
    </div>
  );
}
