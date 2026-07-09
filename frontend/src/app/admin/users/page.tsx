"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit2, KeyRound, Plus, Power, Search, Shield, Trash2, UserRound } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import type { MasterRecord, Page } from "@/types/master";

type UserRecord = MasterRecord & { email: string; phone?: string; role_id: string; territory_id?: string; manager_id?: string };

function UserDrawer({ open, user, roles, onClose, onSave }: { open: boolean; user?: UserRecord; roles: MasterRecord[]; onClose: () => void; onSave: (values: Partial<UserRecord> & { password?: string }) => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm"><aside className="ml-auto h-full w-full max-w-xl overflow-y-auto bg-white shadow-soft"><div className="border-b border-slate-100 p-5"><h2 className="text-xl font-black text-brand-900">{user ? "Edit User" : "Add User"}</h2><p className="muted-copy">Assign role, territory and account access for field teams.</p></div><form className="space-y-5 p-5" onSubmit={(event) => { event.preventDefault(); const fd = new FormData(event.currentTarget); onSave({ name: String(fd.get("name")), email: String(fd.get("email")), phone: String(fd.get("phone") || ""), role_id: String(fd.get("role_id")), password: String(fd.get("password") || ""), is_active: fd.get("is_active") === "on" }); }}><section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><h3 className="mb-3 font-black text-brand-900">Profile</h3><div className="grid gap-3 md:grid-cols-2"><div><label>Name</label><input name="name" defaultValue={user?.name ?? ""} required /></div><div><label>Employee Code</label><input name="employee_code" placeholder="MR-001" /></div><div><label>Email</label><input name="email" type="email" defaultValue={user?.email ?? ""} required /></div><div><label>Phone</label><input name="phone" defaultValue={user?.phone ?? ""} /></div></div></section><section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4"><h3 className="mb-3 font-black text-brand-900">Access</h3><div className="grid gap-3 md:grid-cols-2"><div><label>Role</label><select name="role_id" defaultValue={user?.role_id ?? roles[0]?.id} required>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></div><div><label>Territory</label><input name="territory" placeholder="Assign territory" /></div>{!user && <div className="md:col-span-2"><label>Temporary Password</label><input name="password" type="password" defaultValue="Temp@12345" required /></div>}</div></section><label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 text-sm font-bold normal-case tracking-normal"><input type="checkbox" name="is_active" defaultChecked={user?.is_active ?? true} className="size-5" /> Active user</label><div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Save User</Button></div></form></aside></div>
  );
}

function PasswordDialog({ user, onClose, onSave }: { user?: UserRecord; onClose: () => void; onSave: (password: string) => void }) {
  if (!user) return null;
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 backdrop-blur-sm"><form className="w-full max-w-md rounded-2xl border border-white/70 bg-white p-5 shadow-soft" onSubmit={(event) => { event.preventDefault(); const fd = new FormData(event.currentTarget); onSave(String(fd.get("password"))); }}><h2 className="text-lg font-black text-brand-900">Reset password</h2><p className="muted-copy mt-1">Set a new temporary password for {user.name}.</p><div className="mt-4"><label>New Password</label><input name="password" type="password" minLength={6} defaultValue="Temp@12345" required /></div><div className="mt-5 flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Reset</Button></div></form></div>;
}

export default function UsersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<UserRecord>();
  const [drawer, setDrawer] = useState(false);
  const [deleteUser, setDeleteUser] = useState<UserRecord>();
  const [resetUser, setResetUser] = useState<UserRecord>();
  const users = useQuery({ queryKey: ["users", search], queryFn: () => api<Page<UserRecord>>(pageUrl("/users", { search, size: 50 })) });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api<Page<MasterRecord>>("/roles?size=100") });
  const roleById = Object.fromEntries((roles.data?.items ?? []).map((role) => [role.id, role.name]));
  const refresh = () => qc.invalidateQueries({ queryKey: ["users"] });
  const save = useMutation({ mutationFn: (values: Partial<UserRecord> & { password?: string }) => editing ? api(`/users/${editing.id}`, { method: "PATCH", body: JSON.stringify(values) }) : api("/users", { method: "POST", body: JSON.stringify(values) }), onSuccess: () => { setDrawer(false); setEditing(undefined); refresh(); toast({ title: "User saved", tone: "success" }); } });
  const remove = useMutation({ mutationFn: (user: UserRecord) => api(`/users/${user.id}`, { method: "DELETE" }), onSuccess: () => { refresh(); toast({ title: "User deleted", tone: "success" }); } });
  const reset = useMutation({ mutationFn: ({ user, password }: { user: UserRecord; password: string }) => api(`/users/${user.id}/reset-password`, { method: "POST", body: JSON.stringify({ password }) }), onSuccess: () => { setResetUser(undefined); toast({ title: "Password reset", tone: "success" }); } });
  const status = useMutation({ mutationFn: (user: UserRecord) => api(`/users/${user.id}/${user.is_active ? "deactivate" : "activate"}`, { method: "POST" }), onSuccess: () => { refresh(); toast({ title: "User status updated", tone: "success" }); } });
  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"><div><div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><Shield size={14} /> Access control</div><h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">User & Role Management</h2><p className="muted-copy">Manage field staff, managers, admin access, territory assignment and password resets.</p></div><Button onClick={() => { setEditing(undefined); setDrawer(true); }}><Plus size={16} /> Add User</Button></div>
      <div className="mb-4 grid gap-3 md:grid-cols-3"><Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Users</p><p className="mt-1 text-2xl font-black text-brand-900">{users.data?.total ?? 0}</p></Card><Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Roles</p><p className="mt-1 text-2xl font-black text-brand-900">{roles.data?.total ?? 0}</p></Card><Card className="p-4"><p className="text-xs font-black uppercase text-slate-400">Status</p><p className="mt-1 text-2xl font-black text-emerald-700">Active directory</p></Card></div>
      <Card className="overflow-hidden"><div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between"><h2 className="section-title">Team Directory</h2><label className="relative max-w-sm normal-case tracking-normal"><Search className="absolute left-3 top-2.5 text-slate-400" size={16} /><input className="pl-9" placeholder="Search users" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm"><tr><th className="p-4">Profile</th><th className="p-4">Role / Territory</th><th className="p-4">Contact</th><th className="p-4">Status</th><th className="p-4 text-right">Actions</th></tr></thead><tbody>{users.data?.items.map((user) => <tr key={user.id} className="border-t border-slate-100 hover:bg-brand-50/40"><td className="p-4"><div className="flex items-center gap-3"><div className="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-700"><UserRound size={19} /></div><div><p className="font-black text-slate-900">{user.name}</p><p className="text-xs font-semibold text-slate-400">EMP-{user.id.slice(0, 5)}</p></div></div></td><td className="p-4"><p className="font-bold text-slate-700">{roleById[user.role_id] ?? "Role"}</p><p className="text-xs text-slate-500">Territory pending</p></td><td className="p-4"><p>{user.email}</p><p className="text-xs text-slate-500">{user.phone || "No phone"}</p></td><td className="p-4"><Badge tone={user.is_active ? "green" : "slate"}>{user.is_active ? "Active" : "Inactive"}</Badge></td><td className="p-4"><div className="flex justify-end gap-1"><Button variant="ghost" onClick={() => { setEditing(user); setDrawer(true); }}><Edit2 size={15} /></Button><Button variant="ghost" onClick={() => setResetUser(user)}><KeyRound size={15} /></Button><Button variant="ghost" onClick={() => status.mutate(user)}><Power size={15} /></Button><Button variant="ghost" onClick={() => setDeleteUser(user)}><Trash2 size={15} /></Button></div></td></tr>)}</tbody></table></div></Card>
      <UserDrawer open={drawer} user={editing} roles={roles.data?.items ?? []} onClose={() => setDrawer(false)} onSave={(values) => save.mutate(values)} />
      <PasswordDialog user={resetUser} onClose={() => setResetUser(undefined)} onSave={(password) => resetUser && reset.mutate({ user: resetUser, password })} />
      <ConfirmDialog open={Boolean(deleteUser)} title="Delete user?" description="The user will be soft deleted and deactivated." confirmLabel="Delete" tone="danger" onCancel={() => setDeleteUser(undefined)} onConfirm={() => { if (deleteUser) remove.mutate(deleteUser); setDeleteUser(undefined); }} />
    </AppShell>
  );
}
