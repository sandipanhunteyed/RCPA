"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Edit2, KeyRound, Plus, Power, Search, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { PhoneActions } from "@/components/ui/PhoneActions";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import type { MasterRecord, Page } from "@/types/master";

export type LegacyUserRecord = MasterRecord & {
  email: string;
  phone?: string;
  role_id: string;
  territory_id?: string;
  manager_id?: string;
};

export type LegacyRoleRecord = MasterRecord & {
  code: string;
  description?: string;
};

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

function UserDrawer({
  open,
  user,
  roles,
  territories,
  managers,
  onClose,
  onSave,
}: {
  open: boolean;
  user?: LegacyUserRecord;
  roles: LegacyRoleRecord[];
  territories: MasterRecord[];
  managers: LegacyUserRecord[];
  onClose: () => void;
  onSave: (values: Partial<LegacyUserRecord> & { password?: string }) => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-xl overflow-y-auto bg-white shadow-soft">
        <div className="border-b border-slate-100 p-5">
          <h2 className="text-xl font-black text-brand-900">{user ? "Edit User" : "Add User"}</h2>
          <p className="muted-copy">Assign role, territory, manager, and account status.</p>
        </div>
        <form
          className="space-y-5 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            onSave({
              name: String(formData.get("name")),
              email: String(formData.get("email")),
              phone: String(formData.get("phone") || ""),
              role_id: String(formData.get("role_id")),
              territory_id: String(formData.get("territory_id") || "") || undefined,
              manager_id: String(formData.get("manager_id") || "") || undefined,
              password: String(formData.get("password") || "") || undefined,
              is_active: formData.get("is_active") === "on",
            });
          }}
        >
          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <h3 className="mb-3 font-black text-brand-900">Profile</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label>Name</label>
                <input name="name" defaultValue={user?.name ?? ""} required />
              </div>
              <div>
                <label>Email</label>
                <input name="email" type="email" defaultValue={user?.email ?? ""} required />
              </div>
              <div>
                <label>Phone</label>
                <input name="phone" defaultValue={user?.phone ?? ""} />
                <PhoneActions phone={user?.phone} entityType="User" entityName={user?.name} compact />
              </div>
              <div>
                <label>Role</label>
                <select name="role_id" defaultValue={user?.role_id ?? roles[0]?.id} required>
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <h3 className="mb-3 font-black text-brand-900">Assignment</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label>Territory</label>
                <select name="territory_id" defaultValue={user?.territory_id ?? ""}>
                  <option value="">Unassigned</option>
                  {territories.map((territory) => (
                    <option key={territory.id} value={territory.id}>
                      {String(territory.area ?? territory.name)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Manager</label>
                <select name="manager_id" defaultValue={user?.manager_id ?? ""}>
                  <option value="">No manager</option>
                  {managers
                    .filter((manager) => manager.id !== user?.id)
                    .map((manager) => (
                      <option key={manager.id} value={manager.id}>
                        {manager.name}
                      </option>
                    ))}
                </select>
              </div>
              {!user ? (
                <div className="md:col-span-2">
                  <label>Temporary Password</label>
                  <input name="password" type="password" minLength={8} required />
                </div>
              ) : null}
            </div>
          </section>

          <label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 text-sm font-bold normal-case tracking-normal">
            <input type="checkbox" name="is_active" defaultChecked={user?.is_active ?? true} className="size-5" />
            Active user
          </label>

          <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button>Save User</Button>
          </div>
        </form>
      </aside>
    </div>
  );
}

function PasswordDialog({
  user,
  onClose,
  onSave,
}: {
  user?: LegacyUserRecord;
  onClose: () => void;
  onSave: (password: string) => void;
}) {
  if (!user) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 backdrop-blur-sm">
      <form
        className="w-full max-w-md rounded-2xl border border-white/70 bg-white p-5 shadow-soft"
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          onSave(String(formData.get("password")));
        }}
      >
        <h2 className="text-lg font-black text-brand-900">Reset Password</h2>
        <p className="muted-copy mt-1">Set a new temporary password for {user.name}.</p>
        <div className="mt-4">
          <label>New Password</label>
          <input name="password" type="password" minLength={8} required />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button>Reset Password</Button>
        </div>
      </form>
    </div>
  );
}

export function LegacyUsersWorkspace({
  onUserActivity,
}: {
  onUserActivity: (userId: string) => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<LegacyUserRecord>();
  const [resetUser, setResetUser] = useState<LegacyUserRecord>();
  const [deleteUser, setDeleteUser] = useState<LegacyUserRecord>();

  const users = useQuery({
    queryKey: ["users", "legacy", search],
    queryFn: () => api<Page<LegacyUserRecord>>(pageUrl("/users", { search, size: 100 })),
  });
  const roles = useQuery({
    queryKey: ["roles", "legacy"],
    queryFn: () => api<Page<LegacyRoleRecord>>(pageUrl("/roles", { size: 100 })),
  });
  const territories = useQuery({
    queryKey: ["territories", "legacy"],
    queryFn: () => api<Page<MasterRecord>>(pageUrl("/territories", { size: 200 })),
  });
  const sessions = useQuery({
    queryKey: ["auth-sessions", "legacy"],
    queryFn: () => api<Array<{ id: string; user_id: string; created_at: string; is_active: boolean }>>(pageUrl("/auth/sessions", { include_revoked: true })),
  });

  const userItems = users.data?.items ?? [];
  const roleItems = roles.data?.items ?? [];
  const territoryItems = territories.data?.items ?? [];
  const roleById = Object.fromEntries(roleItems.map((role) => [role.id, role]));
  const territoryById = Object.fromEntries(territoryItems.map((territory) => [territory.id, territory]));
  const userById = Object.fromEntries(userItems.map((user) => [user.id, user]));
  const lastLoginByUser = useMemo(
    () =>
      (sessions.data ?? []).reduce<Record<string, string>>((acc, session) => {
        if (!session.created_at) return acc;
        if (!acc[session.user_id] || new Date(session.created_at).getTime() > new Date(acc[session.user_id]).getTime()) {
          acc[session.user_id] = session.created_at;
        }
        return acc;
      }, {}),
    [sessions.data],
  );

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["users"] });
    void queryClient.invalidateQueries({ queryKey: ["auth-sessions"] });
  };

  const saveUser = useMutation({
    mutationFn: (values: Partial<LegacyUserRecord> & { password?: string }) =>
      editingUser
        ? api(`/users/${editingUser.id}`, { method: "PATCH", body: JSON.stringify(values) })
        : api("/users", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => {
      setDrawerOpen(false);
      setEditingUser(undefined);
      refresh();
      toast({ title: "User saved", tone: "success" });
    },
    onError: (error) =>
      toast({
        title: "Could not save user",
        description: error instanceof Error ? error.message : "Please review the form.",
        tone: "error",
      }),
  });

  const toggleStatus = useMutation({
    mutationFn: (user: LegacyUserRecord) => api(`/users/${user.id}/${user.is_active ? "deactivate" : "activate"}`, { method: "POST" }),
    onSuccess: () => {
      refresh();
      toast({ title: "User status updated", tone: "success" });
    },
  });

  const resetPassword = useMutation({
    mutationFn: ({ user, password }: { user: LegacyUserRecord; password: string }) =>
      api(`/users/${user.id}/reset-password`, { method: "POST", body: JSON.stringify({ password }) }),
    onSuccess: () => {
      setResetUser(undefined);
      toast({ title: "Password reset", tone: "success" });
    },
  });

  const removeUser = useMutation({
    mutationFn: (user: LegacyUserRecord) => api(`/users/${user.id}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleteUser(undefined);
      refresh();
      toast({ title: "User deleted", tone: "success" });
    },
  });

  return (
    <>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between">
          <h2 className="section-title">Users</h2>
          <div className="flex flex-wrap gap-2">
            <label className="relative w-full max-w-sm normal-case tracking-normal">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
              <input className="pl-9" placeholder="Search users" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <Button onClick={() => { setEditingUser(undefined); setDrawerOpen(true); }}>
              <Plus size={16} /> Add User
            </Button>
          </div>
        </div>

        {users.isLoading ? <div className="p-6 text-sm text-slate-500">Loading users...</div> : null}
        {users.isError ? <div className="p-6 text-sm text-rose-600">Unable to load users right now.</div> : null}

        {!users.isLoading && !users.isError ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                <tr>
                  <th className="p-4">Name</th>
                  <th className="p-4">Role</th>
                  <th className="p-4">Territory</th>
                  <th className="p-4">Manager</th>
                  <th className="p-4">Contact</th>
                  <th className="p-4">Last Login</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {userItems.map((user) => (
                  <tr key={user.id} className="border-t border-slate-100 hover:bg-brand-50/40">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                          <UserRound size={19} />
                        </div>
                        <div>
                          <button type="button" className="text-left" onClick={() => onUserActivity(user.id)}>
                            <p className="font-black text-slate-900 hover:text-brand-700">{user.name}</p>
                          </button>
                          <p className="text-xs text-slate-500">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-4 font-bold text-slate-700">{roleById[user.role_id]?.name ?? "Unassigned"}</td>
                    <td className="p-4 text-slate-600">{String(territoryById[user.territory_id ?? ""]?.area ?? territoryById[user.territory_id ?? ""]?.name ?? "Not assigned")}</td>
                    <td className="p-4 text-slate-600">{user.manager_id ? userById[user.manager_id]?.name ?? "Unknown manager" : "Not assigned"}</td>
                    <td className="p-4">
                      <p className="text-slate-700">{user.phone || "No phone"}</p>
                      <PhoneActions phone={user.phone} entityType="User" entityName={user.name} compact />
                    </td>
                    <td className="p-4 text-slate-500">{formatDateTime(lastLoginByUser[user.id])}</td>
                    <td className="p-4">
                      <Badge tone={user.is_active ? "green" : "slate"}>{user.is_active ? "Active" : "Inactive"}</Badge>
                    </td>
                    <td className="p-4">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="secondary" onClick={() => onUserActivity(user.id)}>
                          <Activity size={15} /> View Activity
                        </Button>
                        <Button variant="secondary" onClick={() => { setEditingUser(user); setDrawerOpen(true); }}>
                          <Edit2 size={15} /> Edit
                        </Button>
                        <Button variant="secondary" onClick={() => setResetUser(user)}>
                          <KeyRound size={15} /> Reset Password
                        </Button>
                        <Button variant="secondary" onClick={() => toggleStatus.mutate(user)}>
                          <Power size={15} /> {user.is_active ? "Deactivate" : "Activate"}
                        </Button>
                        <Button variant="danger" onClick={() => setDeleteUser(user)}>
                          <Trash2 size={15} /> Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>

      <UserDrawer
        open={drawerOpen}
        user={editingUser}
        roles={roleItems}
        territories={territoryItems}
        managers={userItems}
        onClose={() => { setDrawerOpen(false); setEditingUser(undefined); }}
        onSave={(values) => saveUser.mutate(values)}
      />
      <PasswordDialog
        user={resetUser}
        onClose={() => setResetUser(undefined)}
        onSave={(password) => resetUser && resetPassword.mutate({ user: resetUser, password })}
      />
      <ConfirmDialog
        open={Boolean(deleteUser)}
        title="Delete user?"
        description="The user will be soft deleted and historical records will stay intact."
        confirmLabel="Delete User"
        tone="danger"
        onCancel={() => setDeleteUser(undefined)}
        onConfirm={() => deleteUser && removeUser.mutate(deleteUser)}
      />
    </>
  );
}
