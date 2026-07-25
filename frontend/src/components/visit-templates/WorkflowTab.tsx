"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { updateVisitTemplate } from "@/lib/visitTemplateApi";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

const WORKFLOW_FLAGS: Array<{ key: keyof Pick<VisitTemplateDetail, "checkin_required" | "checkout_required" | "require_doctor_reference" | "require_product" | "require_prescription" | "require_visit_outcome" | "allow_duplicate_visit_same_day">; label: string; help: string }> = [
  { key: "checkin_required", label: "Check-in Required", help: "Field staff must GPS check-in before working through the visit." },
  { key: "checkout_required", label: "Check-out Required", help: "Field staff must GPS check-out before the visit can be submitted." },
  { key: "require_doctor_reference", label: "Doctor Required", help: "At least one Doctor Reference must be recorded before submission." },
  { key: "require_product", label: "Product Required", help: "At least one Product Observation must be recorded before submission." },
  { key: "require_prescription", label: "Prescription Required", help: "At least one Prescription Observation must be recorded before submission." },
  { key: "require_visit_outcome", label: "Outcome Required", help: "Visit Outcome remarks must be filled in before submission." },
  { key: "allow_duplicate_visit_same_day", label: "Allow Duplicate Visit", help: "Lets field staff create more than one visit to the same retailer on the same day." },
];

export function WorkflowTab({ template }: { template: VisitTemplateDetail }) {
  const qc = useQueryClient();
  const [values, setValues] = useState(() =>
    Object.fromEntries(WORKFLOW_FLAGS.map((flag) => [flag.key, template[flag.key]])) as Record<(typeof WORKFLOW_FLAGS)[number]["key"], boolean>
  );

  const save = useMutation({
    mutationFn: () => updateVisitTemplate(template.id, values),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", template.id] });
      qc.invalidateQueries({ queryKey: ["default-visit-template"] });
      toast({ title: "Workflow rules saved", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save workflow rules", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Controls which steps are mandatory before a Retailer Visit can move forward or be submitted.</p>
      <div className="space-y-3">
        {WORKFLOW_FLAGS.map((flag) => (
          <label key={flag.key} className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
            <input
              type="checkbox"
              className="mt-1"
              aria-label={flag.label}
              checked={values[flag.key]}
              onChange={(event) => setValues((current) => ({ ...current, [flag.key]: event.target.checked }))}
            />
            <span>
              <span className="block font-bold text-slate-800">{flag.label}</span>
              <span className="block text-xs text-slate-500">{flag.help}</span>
            </span>
          </label>
        ))}
      </div>
      <Button type="button" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "Saving..." : "Save Workflow Rules"}
      </Button>
    </div>
  );
}
