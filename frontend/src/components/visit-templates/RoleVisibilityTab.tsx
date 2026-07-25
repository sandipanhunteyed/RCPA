"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { updateVisitTemplate } from "@/lib/visitTemplateApi";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

const ACTIONS: Array<{ key: string; label: string }> = [
  { key: "edit", label: "Edit visit" },
  { key: "view", label: "View visit" },
  { key: "cancel", label: "Cancel visit" },
  { key: "submit", label: "Submit visit" },
  { key: "approve", label: "Approve / review" },
  { key: "manager_override", label: "Manager override" },
];

const ROLES: Array<{ key: string; label: string }> = [
  { key: "admin", label: "Admin" },
  { key: "manager", label: "Manager" },
  { key: "field_staff", label: "MR" },
];

export function RoleVisibilityTab({ template }: { template: VisitTemplateDetail }) {
  const qc = useQueryClient();
  const [matrix, setMatrix] = useState<Record<string, string[]>>(() => {
    const initial: Record<string, string[]> = {};
    for (const action of ACTIONS) initial[action.key] = template.role_visibility?.[action.key] ?? ROLES.map((role) => role.key);
    return initial;
  });

  const save = useMutation({
    mutationFn: () => updateVisitTemplate(template.id, { role_visibility: matrix }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", template.id] });
      qc.invalidateQueries({ queryKey: ["default-visit-template"] });
      toast({ title: "Role visibility saved", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save role visibility", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  function toggle(actionKey: string, roleKey: string) {
    setMatrix((current) => {
      const roles = current[actionKey] ?? [];
      const next = roles.includes(roleKey) ? roles.filter((role) => role !== roleKey) : [...roles, roleKey];
      return { ...current, [actionKey]: next };
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        Choose which roles can perform each action on a Retailer Visit. Super Admin always has full access. A role not checked under &quot;Edit visit&quot; is effectively Readonly for this template.
      </p>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-[11px] font-black uppercase tracking-wide text-slate-400">
              <th className="py-2 pr-4">Action</th>
              {ROLES.map((role) => (
                <th key={role.key} className="px-3 py-2 text-center">
                  {role.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ACTIONS.map((action) => (
              <tr key={action.key} className="border-b border-slate-100/80">
                <td className="py-3 pr-4 font-bold text-slate-700">{action.label}</td>
                {ROLES.map((role) => (
                  <td key={role.key} className="px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      aria-label={`${role.label} can ${action.label.toLowerCase()}`}
                      checked={matrix[action.key]?.includes(role.key) ?? false}
                      onChange={() => toggle(action.key, role.key)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2">
        {ROLES.map((role) => {
          const readonly = !(matrix.edit ?? []).includes(role.key);
          return (
            <span key={role.key} className="flex items-center gap-1 text-xs text-slate-500">
              {role.label}: <Badge tone={readonly ? "amber" : "green"}>{readonly ? "Readonly" : "Can edit"}</Badge>
            </span>
          );
        })}
      </div>

      <Button type="button" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "Saving..." : "Save Role Visibility"}
      </Button>
    </div>
  );
}
