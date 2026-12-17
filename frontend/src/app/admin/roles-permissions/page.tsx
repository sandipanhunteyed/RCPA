"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, Copy, Pencil, Plus, Save, Shield, Trash2, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import { me } from "@/lib/auth";
import type { Page } from "@/types/master";

type RoleItem = {
  id: string;
  name: string;
  code: string;
  description: string | null;
  users_count: number;
  permission_codes: string[];
};

type UserItem = {
  id: string;
  name: string;
  email: string;
  role_id: string;
  is_active: boolean;
  permission_overrides?: { grant?: string[]; revoke?: string[] };
};

const ACTIONS = [
  { key: "view", label: "View" },
  { key: "create", label: "Create" },
  { key: "edit", label: "Edit" },
  { key: "delete", label: "Delete" },
  { key: "approve", label: "Approve" },
  { key: "export", label: "Export" },
] as const;

const MODULES: { key: string; label: string }[] = [
  { key: "dashboard", label: "Dashboard" },
  { key: "users", label: "Employees" },
  { key: "doctors", label: "Doctors (Core / Non-Core)" },
  { key: "master_requests", label: "Master Requests & Approvals" },
  { key: "retailers", label: "Chemists / Retailers" },
  { key: "stockists", label: "Stockists" },
  { key: "products", label: "Products & Pricing" },
  { key: "competitors", label: "Competitors" },
  { key: "territories", label: "HQ / Territories" },
  { key: "beats", label: "Patches / Beats" },
  { key: "attendance", label: "Attendance & Lock" },
  { key: "gps_tracking", label: "GPS & Nearby Locations" },
  { key: "mtp", label: "MTP" },
  { key: "stp", label: "STP & Tour Deviations" },
  { key: "doctor_visits", label: "Doctor Visits, OPD Camps, Meetings & BRF" },
  { key: "chemist_visits", label: "Chemist / Retailer Visits" },
  { key: "rcpa", label: "RCPA & Stockist Visits" },
  { key: "dcr", label: "DCR" },
  { key: "campaigns", label: "Campaigns & Campaign QR" },
  { key: "orders", label: "Orders & Party Monthly Billing" },
  { key: "stock_statement", label: "SSS (Stock & Sales Statement)" },
  { key: "mr_targets", label: "MR Targets" },
  { key: "ta_expenses", label: "TA / Expenses" },
  { key: "leave_requests", label: "Leave Management" },
  { key: "reports", label: "Reports" },
  { key: "analytics", label: "Analytics" },
  { key: "notifications", label: "Notifications & Reminders" },
  { key: "settings", label: "Company Settings" },
];

const ALL_CODES = MODULES.flatMap((m) => ACTIONS.map((a) => `${m.key}.${a.key}`));

export default function RolesPermissionsPage() {
  const qc = useQueryClient();
  const authQ = useQuery({ queryKey: ["me"], queryFn: me });
  const isSuperAdmin = authQ.data?.role === "super_admin";
  const enabledModules = authQ.data?.enabled_modules;
  const visibleModules =
    isSuperAdmin || !enabledModules || enabledModules.length === 0
      ? MODULES
      : MODULES.filter((m) => enabledModules.includes(m.key));
  const visibleCodes = visibleModules.flatMap((m) => ACTIONS.map((a) => `${m.key}.${a.key}`));
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [draftCodes, setDraftCodes] = useState<Set<string>>(new Set());
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newBaseCode, setNewBaseCode] = useState("field_staff");
  const [newDesc, setNewDesc] = useState("");
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editRoleName, setEditRoleName] = useState("");
  const [overrideUserId, setOverrideUserId] = useState<string | null>(null);
  const [overrideGrant, setOverrideGrant] = useState("");

  const rolesQ = useQuery({
    queryKey: ["roles-permissions-list"],
    queryFn: () => api<Page<RoleItem>>(pageUrl("/roles", { size: 100 })),
  });

  const usersQ = useQuery({
    queryKey: ["roles-permissions-users"],
    queryFn: () => api<Page<UserItem>>(pageUrl("/users", { size: 200 })),
  });

  const roles = rolesQ.data?.items ?? [];
  const activeRole = roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null;

  useEffect(() => {
    if (activeRole) {
      setDraftCodes(new Set(activeRole.permission_codes ?? []));
    }
  }, [activeRole?.id, activeRole?.permission_codes]); // eslint-disable-line react-hooks/exhaustive-deps

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["roles-permissions-list"] });
    qc.invalidateQueries({ queryKey: ["roles-permissions-users"] });
  };

  const createRole = useMutation({
    mutationFn: () =>
      api<RoleItem>("/roles", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          code: newBaseCode,
          description: newDesc.trim() || null,
          permission_codes: [],
        }),
      }),
    onSuccess: (created) => {
      invalidate();
      setSelectedRoleId(created.id);
      setShowCreate(false);
      setNewName("");
      setNewDesc("");
      toast({ title: "Custom role created", tone: "success" });
    },
    onError: (e) => toast({ title: "Could not create role", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const renameRole = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      api(`/roles/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
    onSuccess: () => {
      invalidate();
      setEditingRoleId(null);
      toast({ title: "Role updated", tone: "success" });
    },
    onError: (e) => toast({ title: "Update failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const duplicateRole = useMutation({
    mutationFn: (role: RoleItem) =>
      api<RoleItem>(`/roles/${role.id}/duplicate`, {
        method: "POST",
        body: JSON.stringify({ name: `${role.name} Copy` }),
      }),
    onSuccess: (cloned) => {
      invalidate();
      setSelectedRoleId(cloned.id);
      toast({ title: "Role duplicated", tone: "success" });
    },
    onError: (e) => toast({ title: "Duplicate failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const deleteRole = useMutation({
    mutationFn: (roleId: string) => api(`/roles/${roleId}`, { method: "DELETE" }),
    onSuccess: () => {
      setSelectedRoleId(null);
      invalidate();
      toast({ title: "Role deleted", tone: "success" });
    },
    onError: (e) => toast({ title: "Cannot delete role", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const savePermissions = useMutation({
    mutationFn: () =>
      api(`/roles/${activeRole!.id}/permissions`, {
        method: "PUT",
        body: JSON.stringify({ permission_codes: Array.from(draftCodes) }),
      }),
    onSuccess: () => {
      invalidate();
      toast({ title: "Permissions saved", description: `Updated permissions for ${activeRole?.name}.`, tone: "success" });
    },
    onError: (e) => toast({ title: "Save failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const assignUserRole = useMutation({
    mutationFn: ({ userId, roleId }: { userId: string; roleId: string }) =>
      api(`/users/${userId}`, { method: "PATCH", body: JSON.stringify({ role_id: roleId }) }),
    onSuccess: () => {
      invalidate();
      toast({ title: "Employee role updated", tone: "success" });
    },
    onError: (e) => toast({ title: "Assignment failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const saveUserOverrides = useMutation({
    mutationFn: ({ userId, grants }: { userId: string; grants: string[] }) =>
      api(`/users/${userId}`, { method: "PATCH", body: JSON.stringify({ permission_overrides: { grant: grants, revoke: [] } }) }),
    onSuccess: () => {
      invalidate();
      setOverrideUserId(null);
      toast({ title: "Employee permission overrides saved", tone: "success" });
    },
    onError: (e) => toast({ title: "Override failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  function toggleCode(code: string) {
    setDraftCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  function toggleRow(moduleKey: string) {
    const rowCodes = ACTIONS.map((a) => `${moduleKey}.${a.key}`);
    const allChecked = rowCodes.every((c) => draftCodes.has(c));
    setDraftCodes((prev) => {
      const next = new Set(prev);
      for (const c of rowCodes) {
        if (allChecked) next.delete(c);
        else next.add(c);
      }
      return next;
    });
  }

  function toggleAll() {
    const allChecked = visibleCodes.every((c) => draftCodes.has(c));
    setDraftCodes(allChecked ? new Set() : new Set(visibleCodes));
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Settings &amp; Administration</p>
            <h1 className="text-2xl font-black tracking-tight text-brand-900">Roles &amp; Permissions</h1>
            <p className="text-sm text-slate-500">Create custom company roles, configure module-wise permissions, and assign roles to employees.</p>
          </div>
          <Button onClick={() => setShowCreate((v) => !v)}>
            <Plus size={15} /> {showCreate ? "Close" : "Create Custom Role"}
          </Button>
        </div>

        {showCreate && (
          <Card className="p-5 space-y-3">
            <div className="text-sm font-bold text-slate-900">Create Custom Role</div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">
                <span className="text-xs text-slate-500">Role Name *</span>
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Senior Medical Rep" className="mt-1" />
              </label>
              <label className="text-sm">
                <span className="text-xs text-slate-500">Access Level</span>
                <select value={newBaseCode} onChange={(e) => setNewBaseCode(e.target.value)} className="mt-1">
                  <option value="field_staff">Medical Representative / Field Staff</option>
                  <option value="manager">Manager (ABM / RM / ZM)</option>
                  <option value="admin">Company Admin</option>
                </select>
              </label>
              <label className="text-sm">
                <span className="text-xs text-slate-500">Description</span>
                <input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Optional role description" className="mt-1" />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button disabled={!newName.trim() || createRole.isPending} onClick={() => createRole.mutate()}>
                {createRole.isPending ? "Creating..." : "Create Role"}
              </Button>
            </div>
          </Card>
        )}

        <div className="grid gap-5 lg:grid-cols-12">
          {/* Roles List */}
          <Card className="p-4 lg:col-span-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Shield size={16} /> Company Roles ({roles.length})
            </div>
            <div className="space-y-2">
              {roles.map((r) => {
                const isSelected = activeRole?.id === r.id;
                return (
                  <div
                    key={r.id}
                    onClick={() => setSelectedRoleId(r.id)}
                    className={`cursor-pointer rounded-xl border p-3 transition ${isSelected ? "border-brand-600 bg-blue-50/60" : "border-slate-200 hover:bg-slate-50"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      {editingRoleId === r.id ? (
                        <div className="flex flex-1 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <input value={editRoleName} onChange={(e) => setEditRoleName(e.target.value)} className="rounded border px-2 py-1 text-xs" />
                          <Button size="sm" onClick={() => renameRole.mutate({ id: r.id, name: editRoleName })}>Save</Button>
                          <Button size="sm" variant="secondary" onClick={() => setEditingRoleId(null)}>Cancel</Button>
                        </div>
                      ) : (
                        <>
                          <div>
                            <div className="font-bold text-slate-900">{r.name}</div>
                            <div className="text-xs text-slate-500">{r.users_count} employee(s) · {r.permission_codes.length} permissions</div>
                          </div>
                          <Badge tone="slate">{r.code}</Badge>
                        </>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
                      <Button size="sm" variant="ghost" onClick={() => { setEditingRoleId(r.id); setEditRoleName(r.name); }}>
                        <Pencil size={12} /> Edit
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => duplicateRole.mutate(r)}>
                        <Copy size={12} /> Duplicate
                      </Button>
                      {r.code !== "admin" && r.code !== "super_admin" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-600"
                          disabled={r.users_count > 0 || deleteRole.isPending}
                          onClick={() => deleteRole.mutate(r.id)}
                        >
                          <Trash2 size={12} /> Delete
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* 26x6 Permission Matrix */}
          <Card className="p-4 lg:col-span-8 space-y-4">
            {!activeRole ? (
              <p className="text-sm text-slate-500">Select a role to configure permissions.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Permission Matrix — {activeRole.name}</h2>
                    <p className="text-xs text-slate-500">Configure module-wise View, Create, Edit, Delete, Approve, and Export access.</p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={toggleAll}>
                      <CheckSquare size={14} /> Select All
                    </Button>
                    <Button size="sm" onClick={() => savePermissions.mutate()} disabled={savePermissions.isPending}>
                      <Save size={14} /> {savePermissions.isPending ? "Saving..." : "Save Permissions"}
                    </Button>
                  </div>
                </div>

                <div className="max-h-[540px] overflow-auto rounded-xl border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase text-slate-500">
                      <tr className="border-b">
                        <th className="p-2.5">Module</th>
                        {ACTIONS.map((a) => (
                          <th key={a.key} className="p-2.5 text-center">{a.label}</th>
                        ))}
                        <th className="p-2.5 text-center">All</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleModules.map((m) => {
                        const rowAll = ACTIONS.every((a) => draftCodes.has(`${m.key}.${a.key}`));
                        return (
                          <tr key={m.key} className="border-b border-slate-100 hover:bg-slate-50/70">
                            <td className="p-2.5 font-semibold text-slate-800">{m.label}</td>
                            {ACTIONS.map((a) => {
                              const code = `${m.key}.${a.key}`;
                              return (
                                <td key={a.key} className="p-2.5 text-center">
                                  <input
                                    type="checkbox"
                                    checked={draftCodes.has(code)}
                                    onChange={() => toggleCode(code)}
                                    className="h-4 w-4 cursor-pointer"
                                  />
                                </td>
                              );
                            })}
                            <td className="p-2.5 text-center">
                              <input type="checkbox" checked={rowAll} onChange={() => toggleRow(m.key)} className="h-4 w-4 cursor-pointer" />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        </div>

        {/* Employee-wise Role Assignment */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Users size={17} /> Employee-wise Role Assignment &amp; Overrides
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase text-slate-400">
                  <th className="py-2 pr-3">Employee</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Assigned Role</th>
                  <th className="py-2 pr-3">Role Permissions</th>
                  <th className="py-2 text-right">Overrides</th>
                </tr>
              </thead>
              <tbody>
                {(usersQ.data?.items ?? []).map((u) => {
                  const userRole = roles.find((r) => r.id === u.role_id);
                  const grants = u.permission_overrides?.grant ?? [];
                  return (
                    <tr key={u.id} className="border-b border-slate-100">
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">{u.name}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{u.email}</td>
                      <td className="py-2.5 pr-3">
                        <select
                          value={u.role_id}
                          onChange={(e) => assignUserRole.mutate({ userId: u.id, roleId: e.target.value })}
                          className="rounded border bg-white px-2 py-1 text-xs"
                        >
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>{r.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {userRole ? `${userRole.permission_codes.length} role permissions` : "System / Protected"}
                        {grants.length > 0 ? ` (+${grants.length} override)` : ""}
                      </td>
                      <td className="py-2.5 text-right">
                        {overrideUserId === u.id ? (
                          <div className="flex justify-end gap-1.5">
                            <input
                              value={overrideGrant}
                              onChange={(e) => setOverrideGrant(e.target.value)}
                              placeholder="e.g. rcpa.export, reports.view"
                              className="w-56 rounded border px-2 py-1 text-xs"
                            />
                            <Button
                              size="sm"
                              onClick={() =>
                                saveUserOverrides.mutate({
                                  userId: u.id,
                                  grants: overrideGrant.split(",").map((s) => s.trim()).filter(Boolean),
                                })
                              }
                            >
                              Save
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => setOverrideUserId(null)}>Cancel</Button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setOverrideUserId(u.id);
                              setOverrideGrant(grants.join(", "));
                            }}
                          >
                            Overrides
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
