"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { updateVisitTemplate } from "@/lib/visitTemplateApi";
import type { RadiusBehavior, VisitTemplateDetail } from "@/types/visitTemplate";

function numberToText(value: string | number | null) {
  return value === null || value === undefined ? "" : String(value);
}

export function GpsRulesTab({ template }: { template: VisitTemplateDetail }) {
  const qc = useQueryClient();
  const [gpsRequired, setGpsRequired] = useState(template.gps_required);
  const [minimumAccuracy, setMinimumAccuracy] = useState(numberToText(template.minimum_accuracy));
  const [allowedRadius, setAllowedRadius] = useState(numberToText(template.allowed_radius));
  const [radiusBehavior, setRadiusBehavior] = useState<RadiusBehavior>(template.radius_behavior);
  const [manualOverrideAllowed, setManualOverrideAllowed] = useState(template.manual_override_allowed);
  const [manualOverrideReasonRequired, setManualOverrideReasonRequired] = useState(template.manual_override_reason_required);

  const save = useMutation({
    mutationFn: () =>
      updateVisitTemplate(template.id, {
        gps_required: gpsRequired,
        minimum_accuracy: minimumAccuracy === "" ? null : Number(minimumAccuracy),
        allowed_radius: allowedRadius === "" ? null : Number(allowedRadius),
        radius_behavior: radiusBehavior,
        manual_override_allowed: manualOverrideAllowed,
        manual_override_reason_required: manualOverrideReasonRequired,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", template.id] });
      qc.invalidateQueries({ queryKey: ["default-visit-template"] });
      toast({ title: "GPS rules saved", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save GPS rules", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Controls how strictly the visit workspace enforces GPS check-in/out and how it reacts when a field rep is far from the retailer&apos;s verified location.</p>

      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={gpsRequired} onChange={(event) => setGpsRequired(event.target.checked)} />
        GPS Required for this visit type
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm" htmlFor="gps-min-accuracy">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Minimum Accuracy (meters)</span>
          <input id="gps-min-accuracy" type="number" min={0} value={minimumAccuracy} onChange={(event) => setMinimumAccuracy(event.target.value)} placeholder="No minimum" />
        </label>
        <label className="block text-sm" htmlFor="gps-radius">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Allowed Radius (meters)</span>
          <input id="gps-radius" type="number" min={0} value={allowedRadius} onChange={(event) => setAllowedRadius(event.target.value)} placeholder="No limit" />
        </label>
        <label className="block text-sm" htmlFor="gps-radius-behavior">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">When outside the allowed radius</span>
          <select id="gps-radius-behavior" value={radiusBehavior} onChange={(event) => setRadiusBehavior(event.target.value as RadiusBehavior)}>
            <option value="warn">Warn, but allow check-in</option>
            <option value="block">Block check-in</option>
          </select>
        </label>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={manualOverrideAllowed} onChange={(event) => setManualOverrideAllowed(event.target.checked)} />
        Allow Manual Override when GPS capture fails or accuracy is too low
      </label>
      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={manualOverrideReasonRequired} disabled={!manualOverrideAllowed} onChange={(event) => setManualOverrideReasonRequired(event.target.checked)} />
        Require a Manual Reason when a manual override is used
      </label>

      <Button type="button" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "Saving..." : "Save GPS Rules"}
      </Button>
    </div>
  );
}
