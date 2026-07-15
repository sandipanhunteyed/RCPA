"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit2, KeyRound, Laptop, LogOut, Plus, Power, RefreshCw, Search, Shield, Trash2 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { AuditLogsWorkspace } from "@/components/users/AuditLogsWorkspace";
import { HierarchyWorkspace } from "@/components/users/HierarchyWorkspace";
import { LegacyUsersWorkspace, type LegacyRoleRecord, type LegacyUserRecord } from "@/components/users/LegacyUsersWorkspace";
import { WorkforceUsersWorkspace } from "@/components/users/WorkforceUsersWorkspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import { me } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/features";
import { hasPermission } from "@/lib/permissions";
import { useAuthStore } from "@/stores/authStore";
import type { Page } from "@/types/master";
import type { EmployeeRecord } from "@/types/workforce";

type PermissionRecord = { id: string; code: string; description?: string };
type SessionRecord = {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  role_name?: string;
  ip_address?: string;
  user_agent?: string;
  created_at: string;
  expires_at: string;
  revoked_at?: string | null;
  is_active: boolean;
};

type TabKey = "users" | "roles" | "matrix" | "hierarchy" | "sessions" | "audit-logs";
type EmployeeAction = "edit" | "assign-manager" | "assign-territory" | "history";

const matrixModules = [
  { label: "Dashboard", actions: ["view"] },
  { label: "Survey", actions: ["view", "create", "edit", "delete", "manage", "import", "export"] },
  { label: "Products", actions: ["view", "create", "edit", "delete", "import", "export", "manage"] },
  { label: "Retailers", actions: ["view", "create", "edit", "delete", "import", "export", "manage"] },
  { label: "Doctors", actions: ["view", "create", "edit", "delete", "import", "export", "manage"] },
  { label: "Hospitals", actions: ["view", "create", "edit", "delete", "import", "export", "manage"] },
  { label: "Competitors", actions: ["view", "create", "edit", "delete", "import", "export", "manage"] },
  { label: "Territories", actions: ["view", "create", "edit", "delete", "import", "export", "manage"] },
  { label: "Specialities", actions: ["view", "create", "edit", "delete", "import", "export", "manage"] },
  { label: "Degrees", actions: ["view", "create", "edit", "delete", "import", "export", "manage"] },
  { label: "Templates", actions: ["view", "create", "edit", "delete", "manage"] },
  { label: "Users", actions: ["view", "create", "edit", "delete", "manage"] },
  { label: "Roles", actions: ["view", "create", "edit", "delete", "manage"] },
  { label: "Imports", actions: ["view", "import", "manage"] },
  { label: "Exports", actions: ["view", "export", "manage"] },
  { label: "Reports", actions: ["view", "export", "manage"] },
  { label: "Notifications", actions: ["view", "manage"] },
  { label: "Settings", actions: ["view", "edit", "manage"] },
  { label: "Profile", actions: ["view", "edit"] },
] as const;

function permissionCode(module: string, action: string) {
  return `${module.toLowerCase().replaceAll(" / ", ".").replaceAll(" ", "_")}.${action}`;
}

function humanPermission(code: string) {
  return code.replaceAll(".", " ").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function sessionLabel(session: SessionRecord) {
  const agent = session.user_agent?.trim();
  if (!agent) return "Unknown device";
  return agent.length > 72 ? `${agent.slice(0, 72)}...` : agent;
}

function RoleDrawer({
  open,
  role,
  onClose,
  onSave,
}: {
  open: boolean;
  role?: LegacyRoleRecord;
  onClose: () => void;
  onSave: (values: Partial<LegacyRoleRecord>) => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-xl overflow-y-auto bg-white shadow-soft">
        <div className="border-b border-slate-100 p-5">
          <h2 className="text-xl font-black text-brand-900">{role ? "Edit Role" : "Add Role"}</h2>
          <p className="muted-copy">Create or update admin-friendly role definitions.</p>
        </div>
        <form
          className="space-y-5 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            onSave({
              name: String(formData.get("name")),
              code: String(formData.get("code")),
              description: String(formData.get("description") || ""),
              is_active: formData.get("is_active") === "on",
            });
          }}
        >
          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <h3 className="mb-3 font-black text-brand-900">Role Setup</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label>Role Name</label>
                <input name="name" defaultValue={role?.name ?? ""} required />
              </div>
              <div>
                <label>Role Code</label>
                <input name="code" defaultValue={role?.code ?? ""} required />
              </div>
              <div className="md:col-span-2">
                <label>Description</label>
                <textarea name="description" defaultValue={role?.description ?? ""} rows={4} />
              </div>
            </div>
          </section>
          <label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 text-sm font-bold normal-case tracking-normal">
            <input type="checkbox" name="is_active" defaultChecked={role?.is_active ?? true} className="size-5" />
            Active role
          </label>
          <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button>Save Role</Button>
          </div>
        </form>
      </aside>
    </div>
  );
}

function UsersPageContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const authUser = useAuthStore((state) => state.user);
  const currentUser = useQuery({ queryKey: ["me"], queryFn: me, enabled: !authUser, staleTime: 60_000 });
  const effectiveUser = authUser ?? currentUser.data;

  const workforceFlag = isFeatureEnabled("workforceHierarchy");
  const workforceEnabled = workforceFlag && hasPermission(effectiveUser, "workforce.view");
  const canViewHierarchy = workforceEnabled && hasPermission(effectiveUser, "workforce.view_hierarchy");
  const canViewAudit = hasPermission(effectiveUser, "audit_logs.view");
  const canExportAudit = hasPermission(effectiveUser, "audit_logs.export");

  const availableTabs = useMemo(() => {
    const items: Array<{ key: TabKey; label: string; hidden?: boolean }> = [
      { key: "users", label: workforceEnabled ? "Users & Employees" : "Users" },
      { key: "roles", label: "Roles" },
      { key: "matrix", label: "Permissions Matrix" },
      { key: "hierarchy", label: "Hierarchy", hidden: !canViewHierarchy },
      { key: "sessions", label: "Sessions / Security" },
      { key: "audit-logs", label: "Audit Logs", hidden: !canViewAudit },
    ];
    return items.filter((item) => !item.hidden);
  }, [canViewAudit, canViewHierarchy, workforceEnabled]);

  const requestedTab = (searchParams.get("tab") as TabKey | null) ?? "users";
  const fallbackTab = availableTabs[0]?.key ?? "users";
  const initialTab = availableTabs.some((item) => item.key === requestedTab) ? requestedTab : fallbackTab;
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [selectedRoleId, setSelectedRoleId] = useState<string>();
  const [roleSearch, setRoleSearch] = useState("");
  const [editingRole, setEditingRole] = useState<LegacyRoleRecord>();
  const [roleDrawerOpen, setRoleDrawerOpen] = useState(false);
  const [deleteRole, setDeleteRole] = useState<LegacyRoleRecord>();

  const actorUserId = searchParams.get("actor_user_id") ?? "";
  const hierarchyUserId = searchParams.get("user_id") ?? undefined;
  const requestedAction = (searchParams.get("action") as EmployeeAction | null) ?? null;
  const requestedUserId = searchParams.get("user_id") ?? null;

  useEffect(() => {
    const next = availableTabs.some((item) => item.key === requestedTab) ? requestedTab : fallbackTab;
    setTab(next);
  }, [availableTabs, fallbackTab, requestedTab]);

  const replaceParams = useCallback(
    (updates: Record<string, string | null | undefined>) => {
      const next = new URLSearchParams(searchParams.toString());
      Object.entries(updates).forEach(([key, value]) => {
        if (value === null || value === undefined || value === "") next.delete(key);
        else next.set(key, value);
      });
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const openTab = (nextTab: TabKey) => {
    setTab(nextTab);
    replaceParams({ tab: nextTab });
  };

  const openUserActivity = useCallback((userId: string) => {
    if (!canViewAudit) return;
    setTab("audit-logs");
    replaceParams({ tab: "audit-logs", actor_user_id: userId, user_id: null, action: null });
  }, [canViewAudit, replaceParams]);

  const triggerEmployeeAction = useCallback((action: EmployeeAction, employee: EmployeeRecord) => {
    setTab("users");
    replaceParams({ tab: "users", action, user_id: employee.id, actor_user_id: null });
  }, [replaceParams]);

  const clearEmployeeAction = useCallback(() => {
    if (!requestedAction) return;
    replaceParams({ action: null, user_id: null });
  }, [replaceParams, requestedAction]);

  const usersForAudit = useQuery({
    queryKey: ["users", "audit-directory"],
    queryFn: () => api<Page<LegacyUserRecord>>(pageUrl("/users", { size: 200 })),
    enabled: canViewAudit,
  });
  const roles = useQuery({
    queryKey: ["roles", roleSearch],
    queryFn: () => api<Page<LegacyRoleRecord>>(pageUrl("/roles", { search: roleSearch, size: 100 })),
    enabled: tab === "roles" || tab === "matrix",
  });
  const permissions = useQuery({
    queryKey: ["permissions"],
    queryFn: () => api<PermissionRecord[]>("/permissions"),
    enabled: tab === "matrix",
  });
  const rolePermissions = useQuery({
    queryKey: ["role-permissions", selectedRoleId],
    queryFn: () => api<PermissionRecord[]>(`/roles/${selectedRoleId}/permissions`),
    enabled: tab === "matrix" && !!selectedRoleId,
  });
  const sessions = useQuery({
    queryKey: ["auth-sessions"],
    queryFn: () => api<SessionRecord[]>(pageUrl("/auth/sessions", { include_revoked: true })),
    enabled: tab === "sessions",
  });

  const roleItems = roles.data?.items ?? [];
  const roleUserCounts = useMemo(() => {
    const items = usersForAudit.data?.items ?? [];
    return items.reduce<Record<string, number>>((acc, user) => ({ ...acc, [user.role_id]: (acc[user.role_id] ?? 0) + 1 }), {});
  }, [usersForAudit.data?.items]);
  const selectedPermissionCodes = new Set((rolePermissions.data ?? []).map((permission) => permission.code));
  const availablePermissionCodes = useMemo(() => {
    const builtIn = matrixModules.flatMap((module) => module.actions.map((action) => permissionCode(module.label, action)));
    const existing = (permissions.data ?? []).map((permission) => permission.code);
    return Array.from(new Set([...builtIn, ...existing]));
  }, [permissions.data]);

  const saveRole = useMutation({
    mutationFn: (values: Partial<LegacyRoleRecord>) =>
      editingRole
        ? api(`/roles/${editingRole.id}`, { method: "PATCH", body: JSON.stringify(values) })
        : api("/roles", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => {
      setRoleDrawerOpen(false);
      setEditingRole(undefined);
      void queryClient.invalidateQueries({ queryKey: ["roles"] });
      toast({ title: "Role saved", tone: "success" });
    },
  });
  const deleteRoleMutation = useMutation({
    mutationFn: (role: LegacyRoleRecord) => api(`/roles/${role.id}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleteRole(undefined);
      void queryClient.invalidateQueries({ queryKey: ["roles"] });
      toast({ title: "Role deleted", tone: "success" });
    },
  });
  const toggleRoleStatus = useMutation({
    mutationFn: (role: LegacyRoleRecord) => api(`/roles/${role.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !role.is_active }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["roles"] });
      toast({ title: "Role status updated", tone: "success" });
    },
  });
  const cloneRole = useMutation({
    mutationFn: async (role: LegacyRoleRecord) => {
      const cloned = await api<LegacyRoleRecord>("/roles", { method: "POST", body: JSON.stringify({ name: `${role.name} Copy`, code: `${role.code}_copy`, description: role.description, is_active: true }) });
      const sourcePermissions = await api<PermissionRecord[]>(`/roles/${role.id}/permissions`);
      await api(`/roles/${cloned.id}/permissions`, { method: "PUT", body: JSON.stringify({ permission_codes: sourcePermissions.map((permission) => permission.code) }) });
      return cloned;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["roles"] });
      toast({ title: "Role cloned", tone: "success" });
    },
  });
  const saveRolePermissions = useMutation({
    mutationFn: (codes: string[]) => api(`/roles/${selectedRoleId}/permissions`, { method: "PUT", body: JSON.stringify({ permission_codes: codes }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["role-permissions"] });
      toast({ title: "Permissions updated", tone: "success" });
    },
  });
  const revokeSession = useMutation({
    mutationFn: (session: SessionRecord) => api(`/auth/sessions/${session.id}/revoke`, { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["auth-sessions"] });
      toast({ title: "Session revoked", tone: "success" });
    },
  });
  const logoutAllSessions = useMutation({
    mutationFn: () => api(`/auth/logout-all`, { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["auth-sessions"] });
      toast({ title: "Current user logged out on all devices", tone: "success" });
    },
  });

  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700">
            <Shield size={14} /> Access control
          </div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">User & Role Management</h2>
          <p className="muted-copy">Manage users, roles, permissions, session visibility, and workforce hierarchy from one admin workspace.</p>
        </div>
        {tab === "roles" ? (
          <Button onClick={() => { setEditingRole(undefined); setRoleDrawerOpen(true); }}>
            <Plus size={16} /> Add Role
          </Button>
        ) : null}
      </div>

      <div className="mb-4 grid gap-3 md:grid-cols-3">
        <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Users</p><p className="mt-1 text-2xl font-black text-brand-900">{usersForAudit.data?.total ?? 0}</p></Card>
        <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Roles</p><p className="mt-1 text-2xl font-black text-brand-900">{roles.data?.total ?? 0}</p></Card>
        <Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Permissions</p><p className="mt-1 text-2xl font-black text-brand-900">{permissions.data?.length ?? 0}</p></Card>
      </div>

      <Card className="mb-5 p-3">
        <div className="flex flex-wrap gap-2">
          {availableTabs.map((item) => (
            <button
              key={item.key}
              onClick={() => openTab(item.key)}
              className={`rounded-xl px-4 py-3 text-sm font-black transition ${tab === item.key ? "bg-brand-600 text-white shadow-soft" : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </Card>

      {tab === "users" ? (
        workforceEnabled ? (
          <WorkforceUsersWorkspace
            canCreate={hasPermission(effectiveUser, "workforce.create")}
            canEdit={hasPermission(effectiveUser, "workforce.edit")}
            canDeactivate={hasPermission(effectiveUser, "workforce.deactivate")}
            canAssignManager={hasPermission(effectiveUser, "workforce.assign_manager")}
            canAssignTerritory={hasPermission(effectiveUser, "workforce.assign_territory")}
            canImport={hasPermission(effectiveUser, "workforce.import")}
            canExport={hasPermission(effectiveUser, "workforce.export")}
            onUserActivity={openUserActivity}
            requestedAction={requestedAction}
            requestedUserId={requestedUserId}
            onActionHandled={clearEmployeeAction}
          />
        ) : (
          <LegacyUsersWorkspace onUserActivity={openUserActivity} />
        )
      ) : null}

      {tab === "roles" ? (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between">
            <h2 className="section-title">Roles</h2>
            <label className="relative max-w-sm normal-case tracking-normal">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
              <input className="pl-9" placeholder="Search roles" value={roleSearch} onChange={(event) => setRoleSearch(event.target.value)} />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                <tr><th className="p-4">Role</th><th className="p-4">Code</th><th className="p-4">Description</th><th className="p-4">Users</th><th className="p-4">Status</th><th className="p-4 text-right">Actions</th></tr>
              </thead>
              <tbody>
                {roleItems.map((role) => (
                  <tr key={role.id} className="border-t border-slate-100 hover:bg-brand-50/40">
                    <td className="p-4 font-black text-slate-900">{role.name}</td>
                    <td className="p-4 font-semibold text-slate-600">{role.code}</td>
                    <td className="p-4 text-slate-600">{role.description || "No description"}</td>
                    <td className="p-4">{roleUserCounts[role.id] ?? 0}</td>
                    <td className="p-4"><Badge tone={role.is_active ? "green" : "slate"}>{role.is_active ? "Active" : "Inactive"}</Badge></td>
                    <td className="p-4"><div className="flex justify-end gap-2">
                      <Button variant="secondary" onClick={() => { setEditingRole(role); setRoleDrawerOpen(true); }}><Edit2 size={15} /> Edit</Button>
                      <Button variant="secondary" onClick={() => cloneRole.mutate(role)}><Plus size={15} /> Clone Role</Button>
                      <Button variant="secondary" onClick={() => toggleRoleStatus.mutate(role)}><Power size={15} /> {role.is_active ? "Deactivate" : "Activate"}</Button>
                      <Button variant="danger" onClick={() => setDeleteRole(role)}><Trash2 size={15} /> Delete</Button>
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {tab === "matrix" ? (
        <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
          <Card className="p-4">
            <h2 className="section-title">Role Selector</h2>
            <p className="muted-copy mt-1">Choose a role to review and save module permissions.</p>
            <div className="mt-4 space-y-2">
              {roleItems.map((role) => (
                <button key={role.id} onClick={() => setSelectedRoleId(role.id)} className={`w-full rounded-2xl border px-4 py-3 text-left transition ${selectedRoleId === role.id ? "border-brand-200 bg-brand-50" : "border-slate-100 bg-white hover:bg-slate-50"}`}>
                  <p className="font-black text-brand-900">{role.name}</p>
                  <p className="text-xs text-slate-500">{role.description || humanPermission(role.code)}</p>
                </button>
              ))}
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 p-4">
              <h2 className="section-title">Permissions Matrix</h2>
              <p className="muted-copy mt-1">Rows are business modules. Columns are allowed actions for the selected role.</p>
            </div>
            {!selectedRoleId ? <div className="p-6 text-sm text-slate-500">Select a role to load its permissions.</div> : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[960px] text-sm">
                    <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400">
                      <tr><th className="p-4">Module</th>{Array.from(new Set(matrixModules.flatMap((module) => module.actions))).map((action) => <th key={action} className="p-4 text-center">{action}</th>)}</tr>
                    </thead>
                    <tbody>
                      {matrixModules.map((module) => (
                        <tr key={module.label} className="border-t border-slate-100">
                          <td className="p-4 font-bold text-slate-900">{module.label}</td>
                          {Array.from(new Set(matrixModules.flatMap((item) => item.actions))).map((action) => {
                            const code = permissionCode(module.label, action);
                            const checked = selectedPermissionCodes.has(code);
                            const disabled = !module.actions.includes(action as never);
                            return (
                              <td key={code} className="p-4 text-center">
                                <input
                                  type="checkbox"
                                  className="size-5"
                                  disabled={disabled}
                                  checked={disabled ? false : checked}
                                  onChange={(event) => {
                                    const next = new Set(selectedPermissionCodes);
                                    if (event.target.checked) next.add(code);
                                    else next.delete(code);
                                    queryClient.setQueryData(["role-permissions", selectedRoleId], Array.from(next).map((item) => ({ id: item, code: item, description: humanPermission(item) })));
                                  }}
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-slate-100 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm text-slate-500">Available permission codes: {availablePermissionCodes.length}</p>
                    <Button onClick={() => saveRolePermissions.mutate(Array.from(((queryClient.getQueryData(["role-permissions", selectedRoleId]) as PermissionRecord[] | undefined) ?? rolePermissions.data ?? []).map((permission) => permission.code)))}>
                      Save Permissions
                    </Button>
                  </div>
                </div>
              </>
            )}
          </Card>
        </div>
      ) : null}

      {tab === "hierarchy" && canViewHierarchy ? (
        <HierarchyWorkspace
          initialUserId={hierarchyUserId}
          canEdit={hasPermission(effectiveUser, "workforce.edit")}
          canAssignManager={hasPermission(effectiveUser, "workforce.assign_manager")}
          canAssignTerritory={hasPermission(effectiveUser, "workforce.assign_territory")}
          onUserActivity={openUserActivity}
          onEditEmployee={(employee) => triggerEmployeeAction("edit", employee)}
          onAssignManager={(employee) => triggerEmployeeAction("assign-manager", employee)}
          onAssignTerritory={(employee) => triggerEmployeeAction("assign-territory", employee)}
          onViewAssignments={(employee) => triggerEmployeeAction("history", employee)}
        />
      ) : null}

      {tab === "audit-logs" && canViewAudit ? (
        <AuditLogsWorkspace canExport={canExportAudit} actorUserId={actorUserId} users={usersForAudit.data?.items ?? []} onUserActivity={openUserActivity} />
      ) : null}

      {tab === "sessions" ? (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="section-title">Sessions / Security</h2>
              <p className="muted-copy mt-1">Live login sessions from refresh-token storage, including device, IP, expiry, and revoke controls.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => sessions.refetch()}><RefreshCw size={15} /> Refresh</Button>
              <Button variant="danger" onClick={() => logoutAllSessions.mutate()}><LogOut size={15} /> Logout My Devices</Button>
            </div>
          </div>
          <div className="grid gap-4 border-b border-slate-100 p-4 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-400">Total sessions</p><p className="mt-2 text-2xl font-black text-brand-900">{sessions.data?.length ?? 0}</p></div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-400">Active now</p><p className="mt-2 text-2xl font-black text-brand-900">{(sessions.data ?? []).filter((item) => item.is_active).length}</p></div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-400">Revoked / expired</p><p className="mt-2 text-2xl font-black text-brand-900">{(sessions.data ?? []).filter((item) => !item.is_active).length}</p></div>
          </div>
          {sessions.isLoading ? <div className="p-6 text-sm text-slate-500">Loading sessions...</div> : null}
          {sessions.isError ? <div className="p-6 text-sm text-rose-600">Unable to load session activity right now.</div> : null}
          {!sessions.isLoading && !sessions.isError ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-sm">
                <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                  <tr><th className="p-4">User</th><th className="p-4">Role</th><th className="p-4">Device</th><th className="p-4">IP Address</th><th className="p-4">Logged In</th><th className="p-4">Expires</th><th className="p-4">Status</th><th className="p-4 text-right">Actions</th></tr>
                </thead>
                <tbody>
                  {(sessions.data ?? []).map((session) => (
                    <tr key={session.id} className="border-t border-slate-100 hover:bg-brand-50/40">
                      <td className="p-4"><p className="font-black text-slate-900">{session.user_name}</p><p className="text-xs text-slate-500">{session.user_email}</p></td>
                      <td className="p-4 text-slate-600">{session.role_name || "-"}</td>
                      <td className="p-4"><div className="flex items-start gap-2"><Laptop className="mt-0.5 text-slate-400" size={16} /><span className="text-slate-600">{sessionLabel(session)}</span></div></td>
                      <td className="p-4 text-slate-600">{session.ip_address || "-"}</td>
                      <td className="p-4 text-slate-600">{formatDateTime(session.created_at)}</td>
                      <td className="p-4 text-slate-600">{formatDateTime(session.expires_at)}</td>
                      <td className="p-4"><Badge tone={session.is_active ? "green" : "slate"}>{session.is_active ? "Active" : "Closed"}</Badge></td>
                      <td className="p-4"><div className="flex justify-end gap-2">{session.is_active ? <Button variant="secondary" onClick={() => revokeSession.mutate(session)}><KeyRound size={15} /> Revoke</Button> : <span className="text-xs font-semibold text-slate-400">{session.revoked_at ? `Revoked ${formatDateTime(session.revoked_at)}` : "Expired"}</span>}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Card>
      ) : null}

      <RoleDrawer open={roleDrawerOpen} role={editingRole} onClose={() => setRoleDrawerOpen(false)} onSave={(values) => saveRole.mutate(values)} />
      <ConfirmDialog open={Boolean(deleteRole)} title="Delete role?" description="This removes the role from active use. Please make sure no critical users still depend on it." confirmLabel="Delete Role" tone="danger" onCancel={() => setDeleteRole(undefined)} onConfirm={() => deleteRole && deleteRoleMutation.mutate(deleteRole)} />
    </AppShell>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={<AppShell><Card className="p-6 text-sm text-slate-500">Loading users workspace...</Card></AppShell>}>
      <UsersPageContent />
    </Suspense>
  );
}
