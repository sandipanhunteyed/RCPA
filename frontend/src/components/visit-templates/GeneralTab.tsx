"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { activateVisitTemplate, cloneVisitTemplate, updateVisitTemplate } from "@/lib/visitTemplateApi";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

function invalidateTemplateQueries(qc: ReturnType<typeof useQueryClient>, templateId: string) {
  qc.invalidateQueries({ queryKey: ["admin-visit-templates"] });
  qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", templateId] });
  qc.invalidateQueries({ queryKey: ["default-visit-template"] });
}

export function GeneralTab({ template, onCloned }: { template: VisitTemplateDetail; onCloned: (id: string) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(template.name);
  const [description, setDescription] = useState(template.description ?? "");
  const dirty = name !== template.name || description !== (template.description ?? "");

  const save = useMutation({
    mutationFn: () => updateVisitTemplate(template.id, { name: name.trim(), description: description.trim() || null }),
    onSuccess: () => {
      invalidateTemplateQueries(qc, template.id);
      toast({ title: "General settings saved", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const activate = useMutation({
    mutationFn: () => activateVisitTemplate(template.id),
    onSuccess: () => {
      invalidateTemplateQueries(qc, template.id);
      toast({ title: "Template activated as the company default", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not activate", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const clone = useMutation({
    mutationFn: () => cloneVisitTemplate(template.id, `${template.name} (Copy)`),
    onSuccess: (cloned) => {
      qc.invalidateQueries({ queryKey: ["admin-visit-templates"] });
      toast({ title: "Template cloned", description: `"${cloned.name}" was created with the same sections, fields and active products.`, tone: "success" });
      onCloned(cloned.id);
    },
    onError: (error) => toast({ title: "Could not clone the template", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const isDefault = template.is_default && template.is_active;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {isDefault ? (
            <Badge tone="green">
              <span className="flex items-center gap-1">
                <CheckCircle2 size={13} /> Company Default
              </span>
            </Badge>
          ) : (
            <Badge tone="slate">Not the company default</Badge>
          )}
          <Badge tone={template.is_active ? "green" : "slate"}>{template.is_active ? "Active" : "Inactive"}</Badge>
          <span className="text-xs font-bold text-slate-400">Version {template.version}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" disabled={clone.isPending} onClick={() => clone.mutate()}>
            <Copy size={14} /> {clone.isPending ? "Cloning..." : "Clone"}
          </Button>
          {!isDefault && (
            <Button type="button" disabled={activate.isPending} onClick={() => activate.mutate()}>
              {activate.isPending ? "Activating..." : "Activate as Default"}
            </Button>
          )}
        </div>
      </div>

      <label className="block text-sm" htmlFor="template-name">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Template Name</span>
        <input id="template-name" value={name} onChange={(event) => setName(event.target.value)} />
      </label>

      <label className="block text-sm" htmlFor="template-description">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Description</span>
        <textarea id="template-description" className="min-h-20 w-full" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is this template used for?" />
      </label>

      <Button type="button" disabled={!dirty || !name.trim() || save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "Saving..." : "Save General Settings"}
      </Button>
    </div>
  );
}
