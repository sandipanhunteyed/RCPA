"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Edit2, KeyRound, Laptop, LogOut, Plus, Power, RefreshCw, Search, Shield, Trash2, UserRound, Users2 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { AuditLogsWorkspace } from "@/components/users/AuditLogsWorkspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { PhoneActions } from "@/components/ui/PhoneActions";
import { api, pageUrl } from "@/lib/api";
import { me } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { useAuthStore } from "@/stores/authStore";
import type { MasterRecord, Page } from "@/types/master";

type UserRecord = MasterRecord & { email: string; phone?: string; role_id: string; territory_id?: string; manager_id?: string };
type RoleRecord = MasterRecord & { code: string; description?: string };
type PermissionRecord = { id: string; code: string; description?: string };
type SessionRecord = { id: string; user_id: string; user_name: string; user_email: string; role_name?: string; ip_address?: string; user_agent?: string; created_at: string; expires_at: string; revoked_at?: string | null; is_active: boolean };

type TabKey = "users" | "roles" | "matrix" | "sessions" | "audit-logs";

const tabs: { key: TabKey; label: string; permission?: string }[] = [
  { key: "users", label: "Users" },
  { key: "roles", label: "Roles" },
  { key: "matrix", label: "Permissions Matrix" },
  { key: "sessions", label: "Sessions / Security" },
  { key: "audit-logs", label: "Audit Logs", permission: "audit_logs.view" },
];

const formatDateTime = (value?: string | null) => {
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
};

const sessionLabel = (session: SessionRecord) => {
  const agent = session.user_agent?.trim();
  if (!agent) return "Unknown device";
  return agent.length > 72 ? `${agent.slice(0, 72)}...` : agent;
};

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
  return code
    .replaceAll(".", " ")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function UserDrawer({ open, user, roles, territories, managers, onClose, onSave }: { open: boolean; user?: UserRecord; roles: RoleRecord[]; territories: MasterRecord[]; managers: UserRecord[]; onClose: () => void; onSave: (values: Partial<UserRecord> & { password?: string }) => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-xl overflow-y-auto bg-white shadow-soft">
        <div className="border-b border-slate-100 p-5"><h2 className="text-xl font-black text-brand-900">{user ? "Edit User" : "Add User"}</h2><p className="muted-copy">Assign role, territory, manager, and account status.</p></div>
        <form className="space-y-5 p-5" onSubmit={(event) => { event.preventDefault(); const fd = new FormData(event.currentTarget); onSave({ name: String(fd.get("name")), email: String(fd.get("email")), phone: String(fd.get("phone") || ""), role_id: String(fd.get("role_id")), territory_id: String(fd.get("territory_id") || "") || undefined, manager_id: String(fd.get("manager_id") || "") || undefined, password: String(fd.get("password") || "") || undefined, is_active: fd.get("is_active") === "on" }); }}>
          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><h3 className="mb-3 font-black text-brand-900">Profile</h3><div className="grid gap-3 md:grid-cols-2"><div><label>Name</label><input name="name" defaultValue={user?.name ?? ""} required /></div><div><label>Email</label><input name="email" type="email" defaultValue={user?.email ?? ""} required /></div><div><label>Phone</label><input name="phone" defaultValue={user?.phone ?? ""} /><PhoneActions phone={user?.phone} entityType="User" entityName={user?.name} compact /></div><div><label>Role</label><select name="role_id" defaultValue={user?.role_id ?? roles[0]?.id} required>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></div></div></section>
          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><h3 className="mb-3 font-black text-brand-900">Assignment</h3><div className="grid gap-3 md:grid-cols-2"><div><label>Territory</label><select name="territory_id" defaultValue={user?.territory_id ?? ""}><option value="">Unassigned</option>{territories.map((territory) => <option key={territory.id} value={territory.id}>{territory.area || territory.name}</option>)}</select></div><div><label>Manager</label><select name="manager_id" defaultValue={user?.manager_id ?? ""}><option value="">No manager</option>{managers.filter((manager) => manager.id !== user?.id).map((manager) => <option key={manager.id} value={manager.id}>{manager.name}</option>)}</select></div>{!user && <div className="md:col-span-2"><label>Temporary Password</label><input name="password" type="password" minLength={6} defaultValue="Temp@12345" required /></div>}</div></section>
          <label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 text-sm font-bold normal-case tracking-normal"><input type="checkbox" name="is_active" defaultChecked={user?.is_active ?? true} className="size-5" /> Active user</label>
          <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Save User</Button></div>
        </form>
      </aside>
    </div>
  );
}

function RoleDrawer({ open, role, onClose, onSave }: { open: boolean; role?: RoleRecord; onClose: () => void; onSave: (values: Partial<RoleRecord>) => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-xl overflow-y-auto bg-white shadow-soft">
        <div className="border-b border-slate-100 p-5"><h2 className="text-xl font-black text-brand-900">{role ? "Edit Role" : "Add Role"}</h2><p className="muted-copy">Create or update admin-friendly role definitions.</p></div>
        <form className="space-y-5 p-5" onSubmit={(event) => { event.preventDefault(); const fd = new FormData(event.currentTarget); onSave({ name: String(fd.get("name")), code: String(fd.get("code")), description: String(fd.get("description") || ""), is_active: fd.get("is_active") === "on" }); }}>
          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><h3 className="mb-3 font-black text-brand-900">Role Setup</h3><div className="grid gap-3 md:grid-cols-2"><div><label>Role Name</label><input name="name" defaultValue={role?.name ?? ""} required /></div><div><label>Role Code</label><input name="code" defaultValue={role?.code ?? ""} required /></div><div className="md:col-span-2"><label>Description</label><textarea name="description" defaultValue={role?.description ?? ""} rows={4} placeholder="What this role is responsible for" /></div></div></section>
          <label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 text-sm font-bold normal-case tracking-normal"><input type="checkbox" name="is_active" defaultChecked={role?.is_active ?? true} className="size-5" /> Active role</label>
          <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Save Role</Button></div>
        </form>
      </aside>
    </div>
  );
}

function PasswordDialog({ user, onClose, onSave }: { user?: UserRecord; onClose: () => void; onSave: (password: string) => void }) {
  if (!user) return null;
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 backdrop-blur-sm"><form className="w-full max-w-md rounded-2xl border border-white/70 bg-white p-5 shadow-soft" onSubmit={(event) => { event.preventDefault(); const fd = new FormData(event.currentTarget); onSave(String(fd.get("password"))); }}><h2 className="text-lg font-black text-brand-900">Reset Password</h2><p className="muted-copy mt-1">Set a new temporary password for {user.name}.</p><div className="mt-4"><label>New Password</label><input name="password" type="password" minLength={6} defaultValue="Temp@12345" required /></div><div className="mt-5 flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Reset Password</Button></div></form></div>;
}

function UsersPageContent() {
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const authUser = useAuthStore((state) => state.user);
  const currentUser = useQuery({ queryKey: ["me"], queryFn: me, enabled: !authUser, staleTime: 60_000 });
  const effectiveUser = authUser ?? currentUser.data;
  const canViewAudit = hasPermission(effectiveUser, "audit_logs.view");
  const canExportAudit = hasPermission(effectiveUser, "audit_logs.export");
  const initialTab = (searchParams.get("tab") as TabKey | null) ?? "users";
  const [tab, setTab] = useState<TabKey>(initialTab === "audit-logs" ? "audit-logs" : initialTab);
  const [search, setSearch] = useState("");
  const [roleSearch, setRoleSearch] = useState("");
  const [editingUser, setEditingUser] = useState<UserRecord>();
  const [editingRole, setEditingRole] = useState<RoleRecord>();
  const [userDrawer, setUserDrawer] = useState(false);
  const [roleDrawer, setRoleDrawer] = useState(false);
  const [deleteUser, setDeleteUser] = useState<UserRecord>();
  const [deleteRole, setDeleteRole] = useState<RoleRecord>();
  const [resetUser, setResetUser] = useState<UserRecord>();
  const [selectedRoleId, setSelectedRoleId] = useState<string>();
  const [auditActorUserId, setAuditActorUserId] = useState(searchParams.get("actor_user_id") ?? "");

  useEffect(() => {
    const nextTab = (searchParams.get("tab") as TabKey | null) ?? "users";
    if (nextTab === "audit-logs" && canViewAudit) setTab("audit-logs");
    else if (nextTab && nextTab !== "audit-logs") setTab(nextTab);
    setAuditActorUserId(searchParams.get("actor_user_id") ?? "");
  }, [searchParams, canViewAudit]);

  useEffect(() => {
    if (!canViewAudit && tab === "audit-logs") {
      setTab("users");
    }
  }, [canViewAudit, tab]);

  const users = useQuery({ queryKey: ["users", search], queryFn: () => api<Page<UserRecord>>(pageUrl("/users", { search, size: 100 })) });
  const roles = useQuery({ queryKey: ["roles", roleSearch], queryFn: () => api<Page<RoleRecord>>(pageUrl("/roles", { search: roleSearch, size: 100 })) });
  const territories = useQuery({ queryKey: ["territories", "all"], queryFn: () => api<Page<MasterRecord>>(pageUrl("/territories", { size: 200 })) });
  const permissions = useQuery({ queryKey: ["permissions"], queryFn: () => api<PermissionRecord[]>("/permissions") });
  const rolePermissions = useQuery({ queryKey: ["role-permissions", selectedRoleId], enabled: !!selectedRoleId, queryFn: () => api<PermissionRecord[]>(`/roles/${selectedRoleId}/permissions`) });
  const sessions = useQuery({ queryKey: ["auth-sessions"], queryFn: () => api<SessionRecord[]>(pageUrl("/auth/sessions", { include_revoked: true })) });

  const roleItems = roles.data?.items ?? [];
  const userItems = users.data?.items ?? [];
  const territoryItems = territories.data?.items ?? [];
  const roleById = Object.fromEntries(roleItems.map((role) => [role.id, role]));
  const territoryById = Object.fromEntries(territoryItems.map((territory) => [territory.id, territory]));
  const userById = Object.fromEntries(userItems.map((user) => [user.id, user]));
  const roleUserCounts = useMemo(() => userItems.reduce<Record<string, number>>((acc, user) => ({ ...acc, [user.role_id]: (acc[user.role_id] ?? 0) + 1 }), {}), [userItems]);
  const sessionItems = sessions.data ?? [];
  const selectedPermissionCodes = new Set((rolePermissions.data ?? []).map((permission) => permission.code));
  const visibleTabs = tabs.filter((item) => !item.permission || hasPermission(effectiveUser, item.permission));

  const openUserActivity = (userId: string) => {
    if (!canViewAudit) return;
    setAuditActorUserId(userId);
    setTab("audit-logs");
    const query = new URLSearchParams(searchParams.toString());
    query.set("tab", "audit-logs");
    query.set("actor_user_id", userId);
    router.replace(`${pathname}?${query.toString()}`, { scroll: false });
  };
  const lastLoginByUser = useMemo(() => sessionItems.reduce<Record<string, string>>((acc, session) => {
    if (!session.created_at) return acc;
    if (!acc[session.user_id] || new Date(session.created_at).getTime() > new Date(acc[session.user_id]).getTime()) acc[session.user_id] = session.created_at;
    return acc;
  }, {}), [sessionItems]);

  const refreshUsers = () => void qc.invalidateQueries({ queryKey: ["users"] });
  const refreshRoles = () => void qc.invalidateQueries({ queryKey: ["roles"] });
  const refreshPermissions = () => void qc.invalidateQueries({ queryKey: ["role-permissions"] });
  const refreshSessions = () => void qc.invalidateQueries({ queryKey: ["auth-sessions"] });

  const saveUser = useMutation({ mutationFn: (values: Partial<UserRecord> & { password?: string }) => editingUser ? api(`/users/${editingUser.id}`, { method: "PATCH", body: JSON.stringify(values) }) : api("/users", { method: "POST", body: JSON.stringify(values) }), onSuccess: () => { setUserDrawer(false); setEditingUser(undefined); refreshUsers(); toast({ title: "User saved", tone: "success" }); }, onError: (error) => toast({ title: "Could not save user", description: error instanceof Error ? error.message : "Please review the form.", tone: "error" }) });
  const removeUser = useMutation({ mutationFn: (user: UserRecord) => api(`/users/${user.id}`, { method: "DELETE" }), onSuccess: () => { refreshUsers(); toast({ title: "User deleted", tone: "success" }); } });
  const resetPassword = useMutation({ mutationFn: ({ user, password }: { user: UserRecord; password: string }) => api(`/users/${user.id}/reset-password`, { method: "POST", body: JSON.stringify({ password }) }), onSuccess: () => { setResetUser(undefined); toast({ title: "Password reset", tone: "success" }); } });
  const toggleUserStatus = useMutation({ mutationFn: (user: UserRecord) => api(`/users/${user.id}/${user.is_active ? "deactivate" : "activate"}`, { method: "POST" }), onSuccess: () => { refreshUsers(); toast({ title: "User status updated", tone: "success" }); } });

  const saveRole = useMutation({ mutationFn: (values: Partial<RoleRecord>) => editingRole ? api(`/roles/${editingRole.id}`, { method: "PATCH", body: JSON.stringify(values) }) : api("/roles", { method: "POST", body: JSON.stringify(values) }), onSuccess: () => { setRoleDrawer(false); setEditingRole(undefined); refreshRoles(); toast({ title: "Role saved", tone: "success" }); }, onError: (error) => toast({ title: "Could not save role", description: error instanceof Error ? error.message : "Please review the form.", tone: "error" }) });
  const deleteRoleMutation = useMutation({ mutationFn: (role: RoleRecord) => api(`/roles/${role.id}`, { method: "DELETE" }), onSuccess: () => { refreshRoles(); toast({ title: "Role deleted", tone: "success" }); } });
  const toggleRoleStatus = useMutation({ mutationFn: (role: RoleRecord) => api(`/roles/${role.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !role.is_active }) }), onSuccess: () => { refreshRoles(); toast({ title: "Role status updated", tone: "success" }); } });
  const saveRolePermissions = useMutation({ mutationFn: (codes: string[]) => api<PermissionRecord[]>(`/roles/${selectedRoleId}/permissions`, { method: "PUT", body: JSON.stringify({ permission_codes: codes }) }), onSuccess: () => { refreshPermissions(); permissions.refetch(); toast({ title: "Permissions updated", tone: "success" }); } });
  const cloneRole = useMutation({ mutationFn: async (role: RoleRecord) => { const cloned = await api<RoleRecord>("/roles", { method: "POST", body: JSON.stringify({ name: `${role.name} Copy`, code: `${role.code}_copy`, description: role.description, is_active: true }) }); const sourcePermissions = await api<PermissionRecord[]>(`/roles/${role.id}/permissions`); await api(`/roles/${cloned.id}/permissions`, { method: "PUT", body: JSON.stringify({ permission_codes: sourcePermissions.map((permission) => permission.code) }) }); return cloned; }, onSuccess: () => { refreshRoles(); toast({ title: "Role cloned", tone: "success" }); } });
  const revokeSession = useMutation({ mutationFn: (session: SessionRecord) => api(`/auth/sessions/${session.id}/revoke`, { method: "POST" }), onSuccess: () => { refreshSessions(); toast({ title: "Session revoked", tone: "success" }); } });
  const logoutAllSessions = useMutation({ mutationFn: () => api(`/auth/logout-all`, { method: "POST" }), onSuccess: () => { refreshSessions(); toast({ title: "Current user logged out on all devices", tone: "success" }); } });

  const availablePermissionCodes = useMemo(() => {
    const builtIn = matrixModules.flatMap((module) => module.actions.map((action) => permissionCode(module.label, action)));
    const existing = (permissions.data ?? []).map((permission) => permission.code);
    return Array.from(new Set([...builtIn, ...existing]));
  }, [permissions.data]);

  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"><div><div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><Shield size={14} /> Access control</div><h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">User & Role Management</h2><p className="muted-copy">Manage users, roles, permissions, and session visibility from one admin workspace.</p></div>{tab === "users" ? <Button onClick={() => { setEditingUser(undefined); setUserDrawer(true); }}><Plus size={16} /> Add User</Button> : tab === "roles" ? <Button onClick={() => { setEditingRole(undefined); setRoleDrawer(true); }}><Plus size={16} /> Add Role</Button> : null}</div>

      <div className="mb-4 grid gap-3 md:grid-cols-3"><Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Users</p><p className="mt-1 text-2xl font-black text-brand-900">{users.data?.total ?? 0}</p></Card><Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Roles</p><p className="mt-1 text-2xl font-black text-brand-900">{roles.data?.total ?? 0}</p></Card><Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Permissions</p><p className="mt-1 text-2xl font-black text-brand-900">{permissions.data?.length ?? 0}</p></Card></div>

      <Card className="mb-5 p-3"><div className="flex flex-wrap gap-2">{visibleTabs.map((item) => <button key={item.key} onClick={() => setTab(item.key)} className={`rounded-xl px-4 py-3 text-sm font-black transition ${tab === item.key ? "bg-brand-600 text-white shadow-soft" : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800"}`}>{item.label}</button>)}</div></Card>

      {tab === "users" && (
        <Card className="overflow-hidden"><div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between"><h2 className="section-title">Users</h2><label className="relative max-w-sm normal-case tracking-normal"><Search className="absolute left-3 top-2.5 text-slate-400" size={16} /><input className="pl-9" placeholder="Search users" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm"><tr><th className="p-4">Name</th><th className="p-4">Role</th><th className="p-4">Territory</th><th className="p-4">Manager</th><th className="p-4">Contact</th><th className="p-4">Last Login</th><th className="p-4">Status</th><th className="p-4 text-right">Actions</th></tr></thead><tbody>{userItems.map((user) => <tr key={user.id} className="border-t border-slate-100 hover:bg-brand-50/40"><td className="p-4"><div className="flex items-center gap-3"><div className="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-700"><UserRound size={19} /></div><div><button type="button" className="text-left" onClick={() => openUserActivity(user.id)}><p className="font-black text-slate-900 hover:text-brand-700">{user.name}</p></button><p className="text-xs text-slate-500">{user.email}</p></div></div></td><td className="p-4 font-bold text-slate-700">{roleById[user.role_id]?.name ?? "Unassigned"}</td><td className="p-4">{String(territoryById[user.territory_id ?? ""]?.area ?? territoryById[user.territory_id ?? ""]?.name ?? "Not assigned")}</td><td className="p-4">{user.manager_id ? userById[user.manager_id]?.name ?? "Unknown manager" : "Not assigned"}</td><td className="p-4"><p>{user.phone || "No phone"}</p><PhoneActions phone={user.phone} entityType="User" entityName={user.name} compact /></td><td className="p-4 text-slate-500">{formatDateTime(lastLoginByUser[user.id])}</td><td className="p-4"><Badge tone={user.is_active ? "green" : "slate"}>{user.is_active ? "Active" : "Inactive"}</Badge></td><td className="p-4"><div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => openUserActivity(user.id)}><Activity size={15} /> View Activity</Button><Button variant="secondary" onClick={() => { setEditingUser(user); setUserDrawer(true); }}><Edit2 size={15} /> Edit</Button><Button variant="secondary" onClick={() => setResetUser(user)}><KeyRound size={15} /> Reset Password</Button><Button variant="secondary" onClick={() => toggleUserStatus.mutate(user)}><Power size={15} /> {user.is_active ? "Deactivate" : "Activate"}</Button><Button variant="danger" onClick={() => setDeleteUser(user)}><Trash2 size={15} /> Delete</Button></div></td></tr>)}</tbody></table></div></Card>
      )}

      {tab === "roles" && (
        <Card className="overflow-hidden"><div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between"><h2 className="section-title">Roles</h2><label className="relative max-w-sm normal-case tracking-normal"><Search className="absolute left-3 top-2.5 text-slate-400" size={16} /><input className="pl-9" placeholder="Search roles" value={roleSearch} onChange={(event) => setRoleSearch(event.target.value)} /></label></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm"><tr><th className="p-4">Role</th><th className="p-4">Code</th><th className="p-4">Description</th><th className="p-4">Users</th><th className="p-4">Status</th><th className="p-4 text-right">Actions</th></tr></thead><tbody>{roleItems.map((role) => <tr key={role.id} className="border-t border-slate-100 hover:bg-brand-50/40"><td className="p-4 font-black text-slate-900">{role.name}</td><td className="p-4 font-semibold text-slate-600">{role.code}</td><td className="p-4 text-slate-600">{role.description || "No description"}</td><td className="p-4">{roleUserCounts[role.id] ?? 0}</td><td className="p-4"><Badge tone={role.is_active ? "green" : "slate"}>{role.is_active ? "Active" : "Inactive"}</Badge></td><td className="p-4"><div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => { setEditingRole(role); setRoleDrawer(true); }}><Edit2 size={15} /> Edit</Button><Button variant="secondary" onClick={() => cloneRole.mutate(role)}><Users2 size={15} /> Clone Role</Button><Button variant="secondary" onClick={() => toggleRoleStatus.mutate(role)}><Power size={15} /> {role.is_active ? "Deactivate" : "Activate"}</Button><Button variant="danger" onClick={() => setDeleteRole(role)}><Trash2 size={15} /> Delete</Button></div></td></tr>)}</tbody></table></div></Card>
      )}

      {tab === "matrix" && (
        <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
          <Card className="p-4"><h2 className="section-title">Role Selector</h2><p className="muted-copy mt-1">Choose a role to review and save module permissions.</p><div className="mt-4 space-y-2">{roleItems.map((role) => <button key={role.id} onClick={() => setSelectedRoleId(role.id)} className={`w-full rounded-2xl border px-4 py-3 text-left transition ${selectedRoleId === role.id ? "border-brand-200 bg-brand-50" : "border-slate-100 bg-white hover:bg-slate-50"}`}><p className="font-black text-brand-900">{role.name}</p><p className="text-xs text-slate-500">{role.description || humanPermission(role.code)}</p></button>)}</div></Card>
          <Card className="overflow-hidden"><div className="border-b border-slate-100 p-4"><h2 className="section-title">Permissions Matrix</h2><p className="muted-copy mt-1">Rows are business modules. Columns are allowed actions for the selected role.</p></div>{!selectedRoleId ? <div className="p-6 text-sm text-slate-500">Select a role to load its permissions.</div> : <div className="overflow-x-auto"><table className="w-full min-w-[960px] text-sm"><thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400"><tr><th className="p-4">Module</th>{Array.from(new Set(matrixModules.flatMap((module) => module.actions))).map((action) => <th key={action} className="p-4 text-center">{action}</th>)}</tr></thead><tbody>{matrixModules.map((module) => <tr key={module.label} className="border-t border-slate-100"><td className="p-4 font-bold text-slate-900">{module.label}</td>{Array.from(new Set(matrixModules.flatMap((item) => item.actions))).map((action) => { const code = permissionCode(module.label, action); const checked = selectedPermissionCodes.has(code); const disabled = !module.actions.includes(action as never); return <td key={code} className="p-4 text-center"><input type="checkbox" className="size-5" disabled={disabled} checked={disabled ? false : checked} onChange={(event) => { const next = new Set(selectedPermissionCodes); if (event.target.checked) next.add(code); else next.delete(code); saveRolePermissions.reset(); qc.setQueryData(["role-permissions", selectedRoleId], Array.from(next).map((item) => ({ id: item, code: item, description: humanPermission(item) }))); }} /></td>; })}</tr>)}</tbody></table></div>}<div className="border-t border-slate-100 p-4"><div className="flex items-center justify-between gap-3"><p className="text-sm text-slate-500">Available permission codes: {availablePermissionCodes.length}</p><Button disabled={!selectedRoleId} onClick={() => saveRolePermissions.mutate(Array.from(((qc.getQueryData(["role-permissions", selectedRoleId]) as PermissionRecord[] | undefined) ?? rolePermissions.data ?? []).map((permission) => permission.code)))}>Save Permissions</Button></div></div></Card>
        </div>
      )}

      {tab === "audit-logs" && canViewAudit && (
        <AuditLogsWorkspace
          canExport={canExportAudit}
          actorUserId={auditActorUserId}
          users={userItems}
          onUserActivity={openUserActivity}
        />
      )}

      {tab === "sessions" && (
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
            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-400">Total sessions</p><p className="mt-2 text-2xl font-black text-brand-900">{sessionItems.length}</p></div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-400">Active now</p><p className="mt-2 text-2xl font-black text-brand-900">{sessionItems.filter((session) => session.is_active).length}</p></div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-400">Revoked / expired</p><p className="mt-2 text-2xl font-black text-brand-900">{sessionItems.filter((session) => !session.is_active).length}</p></div>
          </div>
          {sessions.isLoading ? <div className="p-6 text-sm text-slate-500">Loading sessions...</div> : null}
          {sessions.isError ? <div className="p-6 text-sm text-rose-600">Unable to load session activity right now.</div> : null}
          {!sessions.isLoading && !sessions.isError ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-sm">
                <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                  <tr>
                    <th className="p-4">User</th>
                    <th className="p-4">Role</th>
                    <th className="p-4">Device</th>
                    <th className="p-4">IP Address</th>
                    <th className="p-4">Logged In</th>
                    <th className="p-4">Expires</th>
                    <th className="p-4">Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sessionItems.map((session) => (
                    <tr key={session.id} className="border-t border-slate-100 hover:bg-brand-50/40">
                      <td className="p-4"><p className="font-black text-slate-900">{session.user_name}</p><p className="text-xs text-slate-500">{session.user_email}</p></td>
                      <td className="p-4 text-slate-600">{session.role_name || "-"}</td>
                      <td className="p-4"><div className="flex items-start gap-2"><Laptop className="mt-0.5 text-slate-400" size={16} /><span className="text-slate-600">{sessionLabel(session)}</span></div></td>
                      <td className="p-4 text-slate-600">{session.ip_address || "-"}</td>
                      <td className="p-4 text-slate-600">{formatDateTime(session.created_at)}</td>
                      <td className="p-4 text-slate-600">{formatDateTime(session.expires_at)}</td>
                      <td className="p-4">{session.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="slate">Closed</Badge>}</td>
                      <td className="p-4"><div className="flex justify-end gap-2">{session.is_active ? <Button variant="secondary" onClick={() => revokeSession.mutate(session)}><Activity size={15} /> Revoke</Button> : <span className="text-xs font-semibold text-slate-400">{session.revoked_at ? `Revoked ${formatDateTime(session.revoked_at)}` : "Expired"}</span>}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Card>
      )}

      <UserDrawer open={userDrawer} user={editingUser} roles={roleItems} territories={territoryItems} managers={userItems} onClose={() => setUserDrawer(false)} onSave={(values) => saveUser.mutate(values)} />
      <RoleDrawer open={roleDrawer} role={editingRole} onClose={() => setRoleDrawer(false)} onSave={(values) => saveRole.mutate(values)} />
      <PasswordDialog user={resetUser} onClose={() => setResetUser(undefined)} onSave={(password) => resetUser && resetPassword.mutate({ user: resetUser, password })} />
      <ConfirmDialog open={Boolean(deleteUser)} title="Delete user?" description="The user will be soft deleted and historical records will stay intact." confirmLabel="Delete User" tone="danger" onCancel={() => setDeleteUser(undefined)} onConfirm={() => { if (deleteUser) removeUser.mutate(deleteUser); setDeleteUser(undefined); }} />
      <ConfirmDialog open={Boolean(deleteRole)} title="Delete role?" description="This removes the role from active use. Please make sure no critical users still depend on it." confirmLabel="Delete Role" tone="danger" onCancel={() => setDeleteRole(undefined)} onConfirm={() => { if (deleteRole) deleteRoleMutation.mutate(deleteRole); setDeleteRole(undefined); }} />
    </AppShell>
  );
}

export default function UsersPage() {
  return <Suspense fallback={<AppShell><Card className="p-6 text-sm text-slate-500">Loading users workspace...</Card></AppShell>}><UsersPageContent /></Suspense>;
}
