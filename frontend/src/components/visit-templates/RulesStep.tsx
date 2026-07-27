"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { GpsRulesTab } from "@/components/visit-templates/GpsRulesTab";
import { WorkflowTab } from "@/components/visit-templates/WorkflowTab";
import { RoleVisibilityTab } from "@/components/visit-templates/RoleVisibilityTab";
import { NotificationsTab } from "@/components/visit-templates/NotificationsTab";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

const GROUPS = [
  { key: "gps", label: "GPS Rules", description: "How strictly location is checked at check-in." },
  { key: "workflow", label: "Workflow", description: "What's required before a visit can be submitted." },
  { key: "roles", label: "Role Visibility", description: "Which roles see which sections." },
  { key: "notifications", label: "Notifications", description: "Who gets notified and when." },
] as const;

/** Step 8 "Rules" bundles the four behavior tabs from the prior tab-based builder into one
 * step (matching the 9-step order an MR actually performs a visit in) so admins configuring
 * business flow never have to hunt across separate top-level tabs for related settings. */
export function RulesStep({ template }: { template: VisitTemplateDetail }) {
  const [openKey, setOpenKey] = useState<string>("gps");

  return (
    <div className="space-y-3">
      {GROUPS.map((group) => {
        const open = openKey === group.key;
        return (
          <div key={group.key} className="overflow-hidden rounded-2xl border border-slate-200">
            <button
              type="button"
              onClick={() => setOpenKey(open ? "" : group.key)}
              className="flex w-full items-center justify-between gap-3 bg-slate-50/70 px-4 py-3 text-left"
            >
              <span>
                <span className="block font-black text-brand-900">{group.label}</span>
                <span className="block text-xs text-slate-500">{group.description}</span>
              </span>
              <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
            {open && (
              <div className="border-t border-slate-100 p-4">
                {group.key === "gps" && <GpsRulesTab template={template} />}
                {group.key === "workflow" && <WorkflowTab template={template} />}
                {group.key === "roles" && <RoleVisibilityTab template={template} />}
                {group.key === "notifications" && <NotificationsTab template={template} />}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
