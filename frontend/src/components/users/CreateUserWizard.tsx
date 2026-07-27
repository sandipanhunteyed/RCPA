"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ArrowRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { Stepper, type StepperStep } from "@/components/shared/Stepper";
import { MasterSearchSelect } from "@/components/shared/MasterSearchSelect";
import { api, pageUrl } from "@/lib/api";
import { useBeats, useTerritories } from "@/lib/visitMasterOptions";
import { groupPermissionsByModule, humanPermission, type PermissionRecord } from "@/lib/permissionDisplay";
import type { Page } from "@/types/master";
import type { LegacyRoleRecord, LegacyUserRecord } from "@/components/users/LegacyUsersWorkspace";

const STEPS: StepperStep[] = [
  { key: "general", label: "General" },
  { key: "role", label: "Role" },
  { key: "manager", label: "Reporting Manager" },
  { key: "territory", label: "Territory Assignment" },
  { key: "beat", label: "Beat Assignment" },
  { key: "permissions", label: "Permission Preset" },
  { key: "review", label: "Review" },
];

type FormState = {
  name: string;
  email: string;
  phone: string;
  password: string;
  role_id: string;
  manager_id: string;
  territory_id: string;
  beat_id: string;
  is_active: boolean;
};

const EMPTY_FORM: FormState = { name: "", email: "", phone: "", password: "", role_id: "", manager_id: "", territory_id: "", beat_id: "", is_active: true };

export function CreateUserWizard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [stepIndex, setStepIndex] = useState(0);
  const [visited, setVisited] = useState<Set<string>>(new Set(["general"]));
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  const roles = useQuery({ queryKey: ["roles", "create-user-wizard"], queryFn: () => api<Page<LegacyRoleRecord>>(pageUrl("/roles", { size: 100 })), enabled: open });
  const managers = useQuery({ queryKey: ["users", "create-user-wizard-managers"], queryFn: () => api<Page<LegacyUserRecord>>(pageUrl("/users", { size: 200 })), enabled: open });
  const territories = useTerritories();
  const beats = useBeats();
  const rolePermissions = useQuery({
    queryKey: ["role-permissions", "create-user-wizard", form.role_id],
    queryFn: () => api<PermissionRecord[]>(`/roles/${form.role_id}/permissions`),
    enabled: open && Boolean(form.role_id) && stepIndex >= STEPS.findIndex((step) => step.key === "permissions"),
  });

  const roleItems = roles.data?.items ?? [];
  const selectedRole = roleItems.find((role) => role.id === form.role_id);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function reset() {
    setForm(EMPTY_FORM);
    setStepIndex(0);
    setVisited(new Set(["general"]));
  }

  const create = useMutation({
    mutationFn: () =>
      api("/users", {
        method: "POST",
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || undefined,
          role_id: form.role_id,
          manager_id: form.manager_id || undefined,
          territory_id: form.territory_id || undefined,
          password: form.password,
          is_active: form.is_active,
        }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["auth-sessions"] });
      toast({ title: "User created", description: `${form.name} can now sign in with the temporary password you set.`, tone: "success" });
      reset();
      onClose();
    },
    onError: (error) => toast({ title: "Could not create the user", description: error instanceof Error ? error.message : "Please review the form and try again.", tone: "error" }),
  });

  function goTo(index: number) {
    setStepIndex(index);
    setVisited((current) => new Set([...current, STEPS[index].key]));
  }

  const stepKey = STEPS[stepIndex].key;
  const generalValid = form.name.trim().length > 0 && form.email.trim().length > 0 && form.password.trim().length >= 8;
  const canAdvance = stepKey === "general" ? generalValid : stepKey === "role" ? Boolean(form.role_id) : true;
  const isLastStep = stepIndex === STEPS.length - 1;

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-slate-950/40 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/70 bg-white shadow-soft">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h2 className="text-xl font-black text-brand-900">Add User</h2>
            <p className="mt-1 text-sm text-slate-500">Set up a new user's access step by step.</p>
          </div>
          <button type="button" onClick={() => { reset(); onClose(); }} className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800" aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="border-b border-slate-100 p-4">
          <Stepper steps={STEPS} activeIndex={stepIndex} completedKeys={visited} onStepClick={goTo} />
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {stepKey === "general" && (
            <div className="space-y-3">
              <label className="block text-sm" htmlFor="new-user-name">
                <span className="text-xs text-slate-500">Full Name</span>
                <input id="new-user-name" value={form.name} onChange={(event) => set("name", event.target.value)} required />
              </label>
              <label className="block text-sm" htmlFor="new-user-email">
                <span className="text-xs text-slate-500">Email</span>
                <input id="new-user-email" type="email" value={form.email} onChange={(event) => set("email", event.target.value)} required />
              </label>
              <label className="block text-sm" htmlFor="new-user-phone">
                <span className="text-xs text-slate-500">Phone</span>
                <input id="new-user-phone" value={form.phone} onChange={(event) => set("phone", event.target.value)} />
              </label>
              <label className="block text-sm" htmlFor="new-user-password">
                <span className="text-xs text-slate-500">Temporary Password (at least 8 characters)</span>
                <input id="new-user-password" type="password" minLength={8} value={form.password} onChange={(event) => set("password", event.target.value)} required />
              </label>
            </div>
          )}

          {stepKey === "role" && (
            <div className="space-y-3">
              <p className="text-sm text-slate-500">The role determines what this user can see and do across the app.</p>
              <MasterSearchSelect
                label="Role"
                value={form.role_id}
                onChange={(value) => set("role_id", value)}
                options={roleItems.filter((role) => role.is_active).map((role) => ({ id: role.id, label: role.name, hint: role.description }))}
                isLoading={roles.isLoading}
                isError={roles.isError}
                emptyMessage="No active roles exist yet. Create one under Settings -> Roles first."
                placeholder="Select a role"
                allowEmpty={false}
                required
              />
            </div>
          )}

          {stepKey === "manager" && (
            <div className="space-y-3">
              <p className="text-sm text-slate-500">Optional. Who does this user report to?</p>
              <MasterSearchSelect
                label="Reporting Manager"
                value={form.manager_id}
                onChange={(value) => set("manager_id", value)}
                options={(managers.data?.items ?? []).filter((user) => user.is_active).map((user) => ({ id: user.id, label: user.name, hint: user.email }))}
                isLoading={managers.isLoading}
                isError={managers.isError}
                emptyMessage="No other users exist yet to assign as a manager."
                placeholder="No manager"
              />
            </div>
          )}

          {stepKey === "territory" && (
            <div className="space-y-3">
              <p className="text-sm text-slate-500">Optional. Which territory is this user primarily responsible for?</p>
              <MasterSearchSelect
                label="Territory"
                value={form.territory_id}
                onChange={(value) => set("territory_id", value)}
                options={(territories.data ?? []).map((territory) => ({ id: territory.id, label: String(territory.area ?? territory.name ?? "Territory") }))}
                isLoading={territories.isLoading}
                isError={territories.isError}
                emptyMessage="No territories exist yet. Create one under Masters -> Territories first."
                placeholder="No territory"
              />
            </div>
          )}

          {stepKey === "beat" && (
            <div className="space-y-3">
              <p className="text-sm text-slate-500">Optional. Which beat does this user typically cover?</p>
              <MasterSearchSelect
                label="Beat"
                value={form.beat_id}
                onChange={(value) => set("beat_id", value)}
                options={(beats.data ?? []).map((beat) => ({ id: beat.id, label: String(beat.name ?? "Beat") }))}
                isLoading={beats.isLoading}
                isError={beats.isError}
                emptyMessage="No beats exist yet. Create one under Masters -> Beats first."
                placeholder="No beat"
              />
              <div className="flex gap-2 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>User accounts are assigned at the Territory level today. This beat selection is for your own reference during setup and is not saved against the user record.</span>
              </div>
            </div>
          )}

          {stepKey === "permissions" && (
            <div className="space-y-3">
              <p className="text-sm text-slate-500">
                Permissions come from the role you chose, not from this wizard directly. This is a preview of what {selectedRole?.name ?? "this role"} grants.
              </p>
              {!form.role_id ? (
                <p className="text-sm text-slate-400">Choose a role first to preview its permissions.</p>
              ) : rolePermissions.isLoading ? (
                <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
              ) : rolePermissions.isError ? (
                <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">Could not load this role's permissions.</p>
              ) : !rolePermissions.data?.length ? (
                <p className="text-sm text-slate-400">This role has no permissions granted yet.</p>
              ) : (
                <div className="space-y-2">
                  {groupPermissionsByModule(rolePermissions.data).map(([module, items]) => (
                    <div key={module} className="rounded-xl border border-slate-100 p-3">
                      <p className="text-xs font-black uppercase tracking-wide text-slate-400">{module.replaceAll("_", " ")}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {items.map((item) => (
                          <Badge key={item.id} tone="green">{humanPermission(item.code).replace(new RegExp(`^${module.replaceAll("_", " ")}`, "i"), "").trim() || humanPermission(item.code)}</Badge>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-xs text-slate-400">To change what this role can do, edit it under Settings -&gt; Permission Matrix.</p>
            </div>
          )}

          {stepKey === "review" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-100 p-4">
                <p className="text-xs font-black uppercase tracking-wide text-slate-400">General</p>
                <p className="mt-1 font-bold text-slate-800">{form.name || "-"}</p>
                <p className="text-sm text-slate-500">{form.email || "-"} {form.phone && `- ${form.phone}`}</p>
              </div>
              <div className="rounded-xl border border-slate-100 p-4">
                <p className="text-xs font-black uppercase tracking-wide text-slate-400">Role</p>
                <p className="mt-1 font-bold text-slate-800">{selectedRole?.name ?? "Not selected"}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-100 p-4">
                  <p className="text-xs font-black uppercase tracking-wide text-slate-400">Reporting Manager</p>
                  <p className="mt-1 font-bold text-slate-800">{(managers.data?.items ?? []).find((user) => user.id === form.manager_id)?.name ?? "Not assigned"}</p>
                </div>
                <div className="rounded-xl border border-slate-100 p-4">
                  <p className="text-xs font-black uppercase tracking-wide text-slate-400">Territory</p>
                  <p className="mt-1 font-bold text-slate-800">{(territories.data ?? []).find((territory) => territory.id === form.territory_id)?.name as string ?? "Not assigned"}</p>
                </div>
              </div>
              {!generalValid && <p className="text-sm font-semibold text-rose-600">Go back to General and fill in name, email and a password of at least 8 characters.</p>}
              {!form.role_id && <p className="text-sm font-semibold text-rose-600">Go back to Role and choose one before creating this user.</p>}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 p-4">
          <Button type="button" variant="secondary" disabled={stepIndex === 0} onClick={() => goTo(Math.max(0, stepIndex - 1))}>
            <ArrowLeft size={15} /> Back
          </Button>
          {isLastStep ? (
            <Button type="button" disabled={!generalValid || !form.role_id || create.isPending} onClick={() => create.mutate()}>
              {create.isPending ? "Creating..." : "Create User"}
            </Button>
          ) : (
            <Button type="button" disabled={!canAdvance} onClick={() => goTo(Math.min(STEPS.length - 1, stepIndex + 1))}>
              Next <ArrowRight size={15} />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
