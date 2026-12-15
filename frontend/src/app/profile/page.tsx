"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, KeyRound, Mail, MapPinned, Phone, ShieldCheck, Store, UserRound, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { me } from "@/lib/auth";
import { fetchRetailerVisits } from "@/lib/retailerVisitApi";
import { useTerritory } from "@/lib/visitMasterOptions";
import { groupPermissionsByModule, humanPermission, moduleLabel, type PermissionRecord } from "@/lib/permissionDisplay";
import type { LegacyRoleRecord, LegacyUserRecord } from "@/components/users/LegacyUsersWorkspace";

function SectionCard({ title, icon: Icon, children }: { title: string; icon: React.ComponentType<{ size?: number; className?: string }>; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-2">
        <Icon size={16} className="text-brand-600" />
        <h2 className="text-sm font-black uppercase tracking-wide text-slate-500">{title}</h2>
      </div>
      {children}
    </Card>
  );
}

export default function ProfilePage() {
  const authUser = useQuery({ queryKey: ["me"], queryFn: me });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const changePassword = useMutation({
    mutationFn: () =>
      api("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      }),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast({ title: "Password updated", description: "Your account password has been changed.", tone: "success" });
    },
    onError: (err) => toast({ title: "Could not change password", description: err instanceof Error ? err.message : "Error", tone: "error" }),
  });

  const fullUser = useQuery({
    queryKey: ["user-full", authUser.data?.id],
    queryFn: () => api<LegacyUserRecord>(`/users/${authUser.data!.id}`),
    enabled: Boolean(authUser.data?.id),
  });

  const role = useQuery({
    queryKey: ["role", fullUser.data?.role_id],
    queryFn: () => api<LegacyRoleRecord>(`/roles/${fullUser.data!.role_id}`),
    enabled: Boolean(fullUser.data?.role_id),
  });

  const manager = useQuery({
    queryKey: ["user-full", fullUser.data?.manager_id],
    queryFn: () => api<LegacyUserRecord>(`/users/${fullUser.data!.manager_id}`),
    enabled: Boolean(fullUser.data?.manager_id),
  });

  const territory = useTerritory(fullUser.data?.territory_id);

  const rolePermissions = useQuery({
    queryKey: ["role-permissions", "profile", fullUser.data?.role_id],
    queryFn: () => api<PermissionRecord[]>(`/roles/${fullUser.data!.role_id}/permissions`),
    enabled: Boolean(fullUser.data?.role_id),
  });

  const myVisits = useQuery({
    queryKey: ["profile-visits", authUser.data?.id],
    queryFn: () => fetchRetailerVisits({ mr_user_id: authUser.data!.id, size: 100 }),
    enabled: Boolean(authUser.data?.id),
  });
  const submittedVisits = useQuery({
    queryKey: ["profile-visits", "submitted", authUser.data?.id],
    queryFn: () => fetchRetailerVisits({ mr_user_id: authUser.data!.id, status: "submitted", size: 1 }),
    enabled: Boolean(authUser.data?.id),
  });
  const draftVisits = useQuery({
    queryKey: ["profile-visits", "draft", authUser.data?.id],
    queryFn: () => fetchRetailerVisits({ mr_user_id: authUser.data!.id, status: "draft", size: 1 }),
    enabled: Boolean(authUser.data?.id),
  });
  const cancelledVisits = useQuery({
    queryKey: ["profile-visits", "cancelled", authUser.data?.id],
    queryFn: () => fetchRetailerVisits({ mr_user_id: authUser.data!.id, status: "cancelled", size: 1 }),
    enabled: Boolean(authUser.data?.id),
  });

  const assignedRetailers = useMemo(() => {
    const counts = new Map<string, { count: number; name: string }>();
    for (const visit of myVisits.data?.items ?? []) {
      const existing = counts.get(visit.retailer_id);
      counts.set(visit.retailer_id, { count: (existing?.count ?? 0) + 1, name: visit.retailer_name ?? "Unknown retailer" });
    }
    return Array.from(counts.entries())
      .map(([retailerId, value]) => ({ retailerId, count: value.count, name: value.name }))
      .sort((a, b) => b.count - a.count);
  }, [myVisits.data]);

  return (
    <AppShell>
      <div className="mb-5">
        <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700">
          <UserRound size={14} /> Your profile
        </div>
        <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">My Profile</h2>
        <p className="muted-copy">Your employee details, reporting structure, assignments, performance and permissions in one place.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Employee" icon={UserRound}>
          {!authUser.data || !fullUser.data ? (
            <p className="text-sm text-slate-500">Loading...</p>
          ) : (
            <div className="space-y-2">
              <p className="text-lg font-black text-brand-900">{fullUser.data.name}</p>
              <p className="flex items-center gap-2 text-sm text-slate-600"><Mail size={14} className="text-slate-400" /> {fullUser.data.email}</p>
              <p className="flex items-center gap-2 text-sm text-slate-600"><Phone size={14} className="text-slate-400" /> {fullUser.data.phone || "No phone on file"}</p>
              <div className="flex items-center gap-2 pt-1">
                <Badge tone={fullUser.data.is_active ? "green" : "slate"}>{fullUser.data.is_active ? "Active" : "Inactive"}</Badge>
                {role.data && <Badge tone="blue">{role.data.name}</Badge>}
              </div>
            </div>
          )}
        </SectionCard>

        <SectionCard title="Reporting Structure" icon={Users}>
          {!fullUser.data ? (
            <p className="text-sm text-slate-500">Loading...</p>
          ) : !fullUser.data.manager_id ? (
            <p className="text-sm text-slate-400">No reporting manager assigned yet.</p>
          ) : manager.isLoading ? (
            <p className="text-sm text-slate-500">Loading manager...</p>
          ) : manager.isError ? (
            <p className="text-sm text-rose-600">Could not load your manager's details.</p>
          ) : (
            <div>
              <p className="font-bold text-slate-800">{manager.data?.name}</p>
              <p className="text-sm text-slate-500">{manager.data?.email}</p>
            </div>
          )}
        </SectionCard>

        <SectionCard title="Assigned Territory" icon={MapPinned}>
          {!fullUser.data ? (
            <p className="text-sm text-slate-500">Loading...</p>
          ) : !fullUser.data.territory_id ? (
            <p className="text-sm text-slate-400">No territory assigned yet. Ask your admin to assign one under Masters -&gt; Territories.</p>
          ) : territory.isLoading ? (
            <p className="text-sm text-slate-500">Loading territory...</p>
          ) : territory.isError ? (
            <p className="text-sm text-rose-600">Could not load your territory.</p>
          ) : (
            <p className="font-bold text-slate-800">{String(territory.data?.area ?? territory.data?.name ?? "Territory")}</p>
          )}
        </SectionCard>

        <SectionCard title="Assigned Beat" icon={MapPinned}>
          <div className="flex gap-2 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>Beat-level assignment isn&apos;t tracked on user accounts yet. Check today&apos;s scheduled retailers under Retailer Visits, or ask your manager which beat you&apos;re covering.</span>
          </div>
        </SectionCard>

        <SectionCard title="Assigned Retailers" icon={Store}>
          {myVisits.isLoading ? (
            <p className="text-sm text-slate-500">Loading visit history...</p>
          ) : myVisits.isError ? (
            <p className="text-sm text-rose-600">Could not load your visit history.</p>
          ) : !assignedRetailers.length ? (
            <p className="text-sm text-slate-400">No retailer visits recorded yet, so there's nothing to show here.</p>
          ) : (
            <div>
              <p className="mb-2 text-xs text-slate-400">Based on your last {myVisits.data?.items.length ?? 0} recorded visits.</p>
              <div className="space-y-1.5">
                {assignedRetailers.slice(0, 8).map((item) => (
                  <div key={item.retailerId} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-sm">
                    <span className="font-bold text-slate-800">{item.name}</span>
                    <Badge tone="slate">{item.count} visit{item.count === 1 ? "" : "s"}</Badge>
                  </div>
                ))}
                {assignedRetailers.length > 8 && <p className="text-xs text-slate-400">+{assignedRetailers.length - 8} more</p>}
              </div>
            </div>
          )}
        </SectionCard>

        <SectionCard title="Performance" icon={BadgeCheck}>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-100 p-3">
              <p className="text-xs font-black uppercase text-slate-400">Total Visits</p>
              <p className="mt-1 text-xl font-black text-brand-900">{myVisits.data?.total ?? 0}</p>
            </div>
            <div className="rounded-xl border border-slate-100 p-3">
              <p className="text-xs font-black uppercase text-slate-400">Submitted</p>
              <p className="mt-1 text-xl font-black text-emerald-700">{submittedVisits.data?.total ?? 0}</p>
            </div>
            <div className="rounded-xl border border-slate-100 p-3">
              <p className="text-xs font-black uppercase text-slate-400">Draft</p>
              <p className="mt-1 text-xl font-black text-slate-700">{draftVisits.data?.total ?? 0}</p>
            </div>
            <div className="rounded-xl border border-slate-100 p-3">
              <p className="text-xs font-black uppercase text-slate-400">Cancelled</p>
              <p className="mt-1 text-xl font-black text-rose-700">{cancelledVisits.data?.total ?? 0}</p>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Permissions" icon={ShieldCheck}>
          {!fullUser.data?.role_id ? (
            <p className="text-sm text-slate-400">No role assigned yet.</p>
          ) : rolePermissions.isLoading ? (
            <p className="text-sm text-slate-500">Loading permissions...</p>
          ) : rolePermissions.isError ? (
            <p className="text-sm text-rose-600">Could not load your permissions.</p>
          ) : !rolePermissions.data?.length ? (
            <p className="text-sm text-slate-400">Your role has no permissions granted yet.</p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {groupPermissionsByModule(rolePermissions.data).map(([module, items]) => (
                <div key={module} className="rounded-xl border border-slate-100 p-3">
                  <p className="text-xs font-black uppercase tracking-wide text-slate-400">{moduleLabel(module)}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {items.map((item) => (
                      <Badge key={item.id} tone="green">{humanPermission(item.code).replace(new RegExp(`^${moduleLabel(module)}`, "i"), "").trim() || humanPermission(item.code)}</Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Account Security & Password" icon={KeyRound}>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              <span className="text-xs text-slate-500">Current Password</span>
              <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="mt-1" />
            </label>
            <label className="text-sm">
              <span className="text-xs text-slate-500">New Password (min 6 chars)</span>
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-1" />
            </label>
            <label className="text-sm">
              <span className="text-xs text-slate-500">Confirm New Password</span>
              <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="mt-1" />
            </label>
          </div>
          <div className="mt-3 flex justify-end">
            <Button
              type="button"
              disabled={!currentPassword || newPassword.length < 6 || newPassword !== confirmPassword || changePassword.isPending}
              onClick={() => changePassword.mutate()}
            >
              {changePassword.isPending ? "Updating..." : "Change Password"}
            </Button>
          </div>
        </SectionCard>
      </div>
    </AppShell>
  );
}
