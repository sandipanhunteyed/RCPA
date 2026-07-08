"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit2, KeyRound, Plus, Power, Trash2 } from "lucide-react";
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
    <div className="fixed inset-0 z-40 bg-slate-900/30">
      <aside className="ml-auto h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-soft">
        <h2 className="text-xl font-bold text-brand-900">{user ? "Edit User" : "Add User"}</h2>
        <form className="mt-5 space-y-4" onSubmit={(event) => { event.preventDefault(); const fd = new FormData(event.currentTarget); onSave({ name: String(fd.get("name")), email: String(fd.get("email")), phone: String(fd.get("phone") || ""), role_id: String(fd.get("role_id")), password: String(fd.get("password") || ""), is_active: fd.get("is_active") === "on" }); }}>
          <div><label>Name</label><input name="name" defaultValue={user?.name ?? ""} required /></div>
          <div><label>Email</label><input name="email" type="email" defaultValue={user?.email ?? ""} required /></div>
          <div><label>Phone</label><input name="phone" defaultValue={user?.phone ?? ""} /></div>
          <div><label>Role</label><select name="role_id" defaultValue={user?.role_id ?? roles[0]?.id} required>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></div>
          {!user && <div><label>Temporary Password</label><input name="password" type="password" defaultValue="Temp@12345" required /></div>}
          <label className="flex items-center gap-2 text-sm normal-case tracking-normal"><input type="checkbox" name="is_active" defaultChecked={user?.is_active ?? true} className="size-4" /> Active</label>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Save</Button></div>
        </form>
      </aside>
    </div>
  );
}

function PasswordDialog({ user, onClose, onSave }: { user?: UserRecord; onClose: () => void; onSave: (password: string) => void }) {
  if (!user) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4">
      <form className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 shadow-soft" onSubmit={(event) => { event.preventDefault(); const fd = new FormData(event.currentTarget); onSave(String(fd.get("password"))); }}>
        <h2 className="text-lg font-bold text-brand-900">Reset password</h2>
        <p className="mt-1 text-sm text-slate-500">Set a new temporary password for {user.name}.</p>
        <div className="mt-4"><label>New Password</label><input name="password" type="password" minLength={6} defaultValue="Temp@12345" required /></div>
        <div className="mt-5 flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Reset</Button></div>
      </form>
    </div>
  );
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
  const refresh = () => qc.invalidateQueries({ queryKey: ["users"] });
  const save = useMutation({ mutationFn: (values: Partial<UserRecord> & { password?: string }) => editing ? api(`/users/${editing.id}`, { method: "PATCH", body: JSON.stringify(values) }) : api("/users", { method: "POST", body: JSON.stringify(values) }), onSuccess: () => { setDrawer(false); setEditing(undefined); refresh(); toast({ title: "User saved", tone: "success" }); } });
  const remove = useMutation({ mutationFn: (user: UserRecord) => api(`/users/${user.id}`, { method: "DELETE" }), onSuccess: () => { refresh(); toast({ title: "User deleted", tone: "success" }); } });
  const reset = useMutation({ mutationFn: ({ user, password }: { user: UserRecord; password: string }) => api(`/users/${user.id}/reset-password`, { method: "POST", body: JSON.stringify({ password }) }), onSuccess: () => { setResetUser(undefined); toast({ title: "Password reset", tone: "success" }); } });
  const status = useMutation({ mutationFn: (user: UserRecord) => api(`/users/${user.id}/${user.is_active ? "deactivate" : "activate"}`, { method: "POST" }), onSuccess: () => { refresh(); toast({ title: "User status updated", tone: "success" }); } });
  return (
    <AppShell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold text-brand-900">User & Role Management</h1><p className="text-sm text-slate-500">Create users, assign roles, reset passwords, and manage account status.</p></div><Button onClick={() => { setEditing(undefined); setDrawer(true); }}><Plus size={16} /> Add User</Button></div>
      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 p-4"><input placeholder="Search users" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">User</th><th className="p-3">Email</th><th className="p-3">Status</th><th className="p-3 text-right">Actions</th></tr></thead><tbody>{users.data?.items.map((user) => <tr key={user.id} className="border-t border-slate-100"><td className="p-3 font-semibold">{user.name}</td><td className="p-3 text-slate-600">{user.email}</td><td className="p-3"><Badge tone={user.is_active ? "green" : "slate"}>{user.is_active ? "Active" : "Inactive"}</Badge></td><td className="p-3"><div className="flex justify-end gap-1"><Button variant="ghost" onClick={() => { setEditing(user); setDrawer(true); }}><Edit2 size={15} /></Button><Button variant="ghost" onClick={() => setResetUser(user)}><KeyRound size={15} /></Button><Button variant="ghost" onClick={() => status.mutate(user)}><Power size={15} /></Button><Button variant="ghost" onClick={() => setDeleteUser(user)}><Trash2 size={15} /></Button></div></td></tr>)}</tbody></table></div>
      </Card>
      <UserDrawer open={drawer} user={editing} roles={roles.data?.items ?? []} onClose={() => setDrawer(false)} onSave={(values) => save.mutate(values)} />
      <PasswordDialog user={resetUser} onClose={() => setResetUser(undefined)} onSave={(password) => resetUser && reset.mutate({ user: resetUser, password })} />
      <ConfirmDialog open={Boolean(deleteUser)} title="Delete user?" description="The user will be soft deleted and deactivated." confirmLabel="Delete" tone="danger" onCancel={() => setDeleteUser(undefined)} onConfirm={() => { if (deleteUser) remove.mutate(deleteUser); setDeleteUser(undefined); }} />
    </AppShell>
  );
}