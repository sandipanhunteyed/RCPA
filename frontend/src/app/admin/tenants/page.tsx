"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Eye, KeyRound, Pencil, Plus, ShieldAlert, ShieldCheck, Sliders } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { me } from "@/lib/auth";

type TenantOverview = {
  id: string;
  name: string;
  code: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  gst: string | null;
  is_active: boolean;
  subscription_plan: string;
  subscription_status: string;
  subscription_start_date: string | null;
  subscription_expiry_date: string | null;
  user_limit: number;
  storage_limit_mb: number;
  enabled_modules: string[];
  feature_flags: Record<string, boolean>;
  created_at: string;
  users_count: number;
  doctors_count: number;
  retailers_count: number;
  visits_count: number;
  admin_user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    is_active: boolean;
  } | null;
};

type PanelMode = "view" | "edit" | "admin" | "subscription" | null;

const SAAS_MODULES: { key: string; label: string }[] = [
  { key: "dashboard", label: "Dashboard" },
  { key: "users", label: "Employee Management" },
  { key: "doctors", label: "Doctor Management" },
  { key: "retailers", label: "Chemist Management" },
  { key: "stockists", label: "Stockist Management" },
  { key: "products", label: "Product Management" },
  { key: "competitors", label: "Competitor Management" },
  { key: "territories", label: "Territory Management" },
  { key: "beats", label: "Beats" },
  { key: "attendance", label: "Attendance" },
  { key: "gps_tracking", label: "GPS Tracking" },
  { key: "mtp", label: "MTP" },
  { key: "stp", label: "STP" },
  { key: "doctor_visits", label: "Doctor Visits" },
  { key: "chemist_visits", label: "Chemist Visits" },
  { key: "rcpa", label: "RCPA" },
  { key: "dcr", label: "DCR" },
  { key: "orders", label: "Orders" },
  { key: "stock_statement", label: "Stock Statement" },
  { key: "mr_targets", label: "MR Targets" },
  { key: "ta_expenses", label: "TA / Expenses" },
  { key: "leave_requests", label: "Leave Management" },
  { key: "reports", label: "Reports" },
  { key: "analytics", label: "Analytics" },
  { key: "notifications", label: "Notifications" },
  { key: "settings", label: "Company Settings" },
];

const STATUS_TONE: Record<string, "green" | "blue" | "red" | "amber" | "slate"> = {
  active: "green",
  trial: "blue",
  suspended: "red",
  expired: "amber",
};

export default function TenantManagementPage() {
  const qc = useQueryClient();
  const auth = useQuery({ queryKey: ["me"], queryFn: me });
  const isSuperAdmin = auth.data?.role === "super_admin";

  const tenants = useQuery({
    queryKey: ["tenants-overview"],
    queryFn: () => api<TenantOverview[]>("/companies/tenants/overview"),
    enabled: isSuperAdmin,
  });

  const [showOnboard, setShowOnboard] = useState(false);
  const [newCoName, setNewCoName] = useState("");
  const [newCoCode, setNewCoCode] = useState("");
  const [newCoPhone, setNewCoPhone] = useState("");
  const [newCoEmail, setNewCoEmail] = useState("");
  const [newCoGst, setNewCoGst] = useState("");
  const [newPlan, setNewPlan] = useState("standard");
  const [newStartDate, setNewStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newExpiryDate, setNewExpiryDate] = useState("");
  const [newUserLimit, setNewUserLimit] = useState("50");
  const [newStorageLimit, setNewStorageLimit] = useState("1024");
  const [newModules, setNewModules] = useState<Set<string>>(() => new Set(SAAS_MODULES.map((m) => m.key)));
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminPhone, setNewAdminPhone] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");

  const [selected, setSelected] = useState<TenantOverview | null>(null);
  const [mode, setMode] = useState<PanelMode>(null);

  // Edit Company fields
  const [editName, setEditName] = useState("");
  const [editCode, setEditCode] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editGst, setEditGst] = useState("");

  // Manage Admin fields
  const [admName, setAdmName] = useState("");
  const [admEmail, setAdmEmail] = useState("");
  const [admPhone, setAdmPhone] = useState("");
  const [admPassword, setAdmPassword] = useState("");
  const [admActive, setAdmActive] = useState(true);

  // Subscription fields
  const [subPlan, setSubPlan] = useState("standard");
  const [subStatus, setSubStatus] = useState("active");
  const [subStartDate, setSubStartDate] = useState("");
  const [subExpiryDate, setSubExpiryDate] = useState("");
  const [subLimit, setSubLimit] = useState("50");
  const [subStorageLimit, setSubStorageLimit] = useState("1024");
  const [subModules, setSubModules] = useState<Set<string>>(new Set());

  const invalidate = () => qc.invalidateQueries({ queryKey: ["tenants-overview"] });

  const onboard = useMutation({
    mutationFn: () =>
      api("/companies/onboard", {
        method: "POST",
        body: JSON.stringify({
          name: newCoName.trim(),
          code: newCoCode.trim() || null,
          phone: newCoPhone.trim() || null,
          email: newCoEmail.trim() || null,
          gst: newCoGst.trim() || null,
          subscription_plan: newPlan,
          subscription_start_date: newStartDate || null,
          subscription_expiry_date: newExpiryDate || null,
          user_limit: Number(newUserLimit || 50),
          storage_limit_mb: Number(newStorageLimit || 1024),
          enabled_modules: Array.from(newModules),
          admin_name: newAdminName.trim(),
          admin_email: newAdminEmail.trim(),
          admin_phone: newAdminPhone.trim() || null,
          admin_password: newAdminPassword,
        }),
      }),
    onSuccess: () => {
      invalidate();
      setShowOnboard(false);
      setNewCoName("");
      setNewCoCode("");
      setNewCoPhone("");
      setNewCoEmail("");
      setNewCoGst("");
      setNewAdminName("");
      setNewAdminEmail("");
      setNewAdminPhone("");
      setNewAdminPassword("");
      toast({ title: "Tenant onboarded", description: "Company, roles, visit template, subscription, and Tenant Admin created.", tone: "success" });
    },
    onError: (err) => toast({ title: "Onboarding failed", description: err instanceof Error ? err.message : "Error", tone: "error" }),
  });

  const saveCompany = useMutation({
    mutationFn: () =>
      api(`/companies/${selected!.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName.trim(),
          code: editCode.trim() || null,
          email: editEmail.trim() || null,
          phone: editPhone.trim() || null,
          gst: editGst.trim() || null,
        }),
      }),
    onSuccess: () => {
      invalidate();
      setMode(null);
      toast({ title: "Company updated", tone: "success" });
    },
    onError: (err) => toast({ title: "Update failed", description: err instanceof Error ? err.message : "Error", tone: "error" }),
  });

  const saveAdmin = useMutation({
    mutationFn: () =>
      api(`/companies/${selected!.id}/admin`, {
        method: "POST",
        body: JSON.stringify({
          name: admName.trim(),
          email: admEmail.trim(),
          phone: admPhone.trim() || null,
          password: admPassword.trim() || null,
          is_active: admActive,
        }),
      }),
    onSuccess: () => {
      invalidate();
      setAdmPassword("");
      setMode(null);
      toast({ title: "Tenant Admin saved", tone: "success" });
    },
    onError: (err) => toast({ title: "Could not save admin", description: err instanceof Error ? err.message : "Error", tone: "error" }),
  });

  const saveSubscription = useMutation({
    mutationFn: () =>
      api(`/companies/${selected!.id}/subscription`, {
        method: "POST",
        body: JSON.stringify({
          subscription_plan: subPlan,
          subscription_status: subStatus,
          subscription_start_date: subStartDate || null,
          subscription_expiry_date: subExpiryDate || null,
          user_limit: Number(subLimit || 50),
          storage_limit_mb: Number(subStorageLimit || 1024),
          enabled_modules: Array.from(subModules),
          feature_flags: selected?.feature_flags ?? {},
        }),
      }),
    onSuccess: () => {
      invalidate();
      setMode(null);
      toast({ title: "Subscription updated", tone: "success" });
    },
    onError: (err) => toast({ title: "Update failed", description: err instanceof Error ? err.message : "Error", tone: "error" }),
  });

  const toggleStatus = useMutation({
    mutationFn: (t: TenantOverview) =>
      api(`/companies/${t.id}/status`, {
        method: "POST",
        body: JSON.stringify({
          is_active: !t.is_active || t.subscription_status === "suspended",
          subscription_status: !t.is_active || t.subscription_status === "suspended" ? "active" : "suspended",
        }),
      }),
    onSuccess: () => {
      invalidate();
      toast({ title: "Tenant status updated", tone: "success" });
    },
    onError: (err) => toast({ title: "Status update failed", description: err instanceof Error ? err.message : "Error", tone: "error" }),
  });

  function openPanel(t: TenantOverview, nextMode: PanelMode) {
    setSelected(t);
    setMode(nextMode);
    if (nextMode === "edit") {
      setEditName(t.name);
      setEditCode(t.code ?? "");
      setEditEmail(t.email ?? "");
      setEditPhone(t.phone ?? "");
      setEditGst(t.gst ?? "");
    } else if (nextMode === "admin") {
      setAdmName(t.admin_user?.name ?? "");
      setAdmEmail(t.admin_user?.email ?? "");
      setAdmPhone(t.admin_user?.phone ?? "");
      setAdmPassword("");
      setAdmActive(t.admin_user?.is_active ?? true);
    } else if (nextMode === "subscription") {
      setSubPlan(t.subscription_plan || "standard");
      setSubStatus(t.subscription_status || "active");
      setSubStartDate(t.subscription_start_date ?? "");
      setSubExpiryDate(t.subscription_expiry_date ?? "");
      setSubLimit(String(t.user_limit || 50));
      setSubStorageLimit(String(t.storage_limit_mb || 1024));
      setSubModules(new Set(t.enabled_modules?.length ? t.enabled_modules : SAAS_MODULES.map((m) => m.key)));
    }
  }

  if (auth.isLoading) {
    return <AppShell><Card className="p-6 text-sm text-slate-500">Loading platform admin...</Card></AppShell>;
  }

  if (!isSuperAdmin) {
    return (
      <AppShell>
        <Card className="p-6 text-sm text-rose-600">Access denied. Only Super Admin can manage platform tenants.</Card>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Super Admin · Platform Owner</p>
            <h1 className="text-2xl font-black tracking-tight text-brand-900">SaaS Tenant Management</h1>
            <p className="text-sm text-slate-500">Onboard pharmaceutical companies, manage Tenant Admins, and control subscriptions and status.</p>
          </div>
          <Button type="button" onClick={() => setShowOnboard((v) => !v)}>
            <Plus size={15} /> {showOnboard ? "Close Onboarding" : "Create Pharmaceutical Company"}
          </Button>
        </div>

        {showOnboard && (
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Building2 size={16} /> Onboard New Pharmaceutical Tenant &amp; Initial Tenant Admin
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm"><span className="text-xs text-slate-500">Company Name *</span><input value={newCoName} onChange={(e) => setNewCoName(e.target.value)} placeholder="e.g. Apex Pharma Pvt Ltd" className="mt-1" /></label>
              <label className="text-sm"><span className="text-xs text-slate-500">Company Code</span><input value={newCoCode} onChange={(e) => setNewCoCode(e.target.value)} placeholder="e.g. APEX" className="mt-1" /></label>
              <label className="text-sm"><span className="text-xs text-slate-500">Company GSTIN</span><input value={newCoGst} onChange={(e) => setNewCoGst(e.target.value)} className="mt-1" /></label>
              <label className="text-sm"><span className="text-xs text-slate-500">Company Phone</span><input value={newCoPhone} onChange={(e) => setNewCoPhone(e.target.value)} className="mt-1" /></label>
              <label className="text-sm"><span className="text-xs text-slate-500">Company Email</span><input value={newCoEmail} onChange={(e) => setNewCoEmail(e.target.value)} className="mt-1" /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm"><span className="text-xs text-slate-500">Plan</span>
                  <select value={newPlan} onChange={(e) => setNewPlan(e.target.value)} className="mt-1">
                    <option value="trial">Trial</option>
                    <option value="starter">Starter</option>
                    <option value="standard">Standard</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </label>
                <label className="text-sm"><span className="text-xs text-slate-500">User Limit</span><input type="number" min="1" value={newUserLimit} onChange={(e) => setNewUserLimit(e.target.value)} className="mt-1" /></label>
              </div>
              <label className="text-sm"><span className="text-xs text-slate-500">Tenant Admin Name *</span><input value={newAdminName} onChange={(e) => setNewAdminName(e.target.value)} className="mt-1" /></label>
              <label className="text-sm"><span className="text-xs text-slate-500">Tenant Admin Email *</span><input type="email" value={newAdminEmail} onChange={(e) => setNewAdminEmail(e.target.value)} placeholder="admin@company.com" className="mt-1" /></label>
              <label className="text-sm"><span className="text-xs text-slate-500">Initial Password * (min 6 chars)</span><input type="password" value={newAdminPassword} onChange={(e) => setNewAdminPassword(e.target.value)} className="mt-1" /></label>
              <label className="text-sm"><span className="text-xs text-slate-500">Start Date</span><input type="date" value={newStartDate} onChange={(e) => setNewStartDate(e.target.value)} className="mt-1" /></label>
              <label className="text-sm"><span className="text-xs text-slate-500">Expiry Date</span><input type="date" value={newExpiryDate} onChange={(e) => setNewExpiryDate(e.target.value)} className="mt-1" /></label>
              <label className="text-sm"><span className="text-xs text-slate-500">Storage Limit (MB)</span><input type="number" min="100" value={newStorageLimit} onChange={(e) => setNewStorageLimit(e.target.value)} className="mt-1" /></label>
            </div>
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Module Access Entitlements ({newModules.size} selected)</span>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setNewModules(new Set(SAAS_MODULES.map((m) => m.key)))}>Select All</Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setNewModules(new Set())}>Clear</Button>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-4 md:grid-cols-6">
                {SAAS_MODULES.map((m) => (
                  <label key={m.key} className="flex items-center gap-1.5 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={newModules.has(m.key)}
                      onChange={() =>
                        setNewModules((prev) => {
                          const next = new Set(prev);
                          if (next.has(m.key)) next.delete(m.key);
                          else next.add(m.key);
                          return next;
                        })
                      }
                    />
                    {m.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowOnboard(false)}>Cancel</Button>
              <Button
                type="button"
                disabled={!newCoName.trim() || !newAdminName.trim() || !newAdminEmail.trim() || newAdminPassword.length < 6 || onboard.isPending}
                onClick={() => onboard.mutate()}
              >
                {onboard.isPending ? "Creating..." : "Create Company & Tenant Admin"}
              </Button>
            </div>
          </Card>
        )}

        {selected && mode && (
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {mode === "view" && `Company Usage & Details — ${selected.name}`}
                {mode === "edit" && `Edit Company — ${selected.name}`}
                {mode === "admin" && `Manage Tenant Admin — ${selected.name}`}
                {mode === "subscription" && `Subscription & Limits — ${selected.name}`}
              </h2>
              <Button size="sm" variant="secondary" onClick={() => setMode(null)}>Close</Button>
            </div>

            {mode === "view" && (
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 p-3"><div className="text-xs text-slate-500">Users / Limit</div><div className="text-xl font-black">{selected.users_count} / {selected.user_limit}</div></div>
                <div className="rounded-xl border border-slate-200 p-3"><div className="text-xs text-slate-500">Doctors</div><div className="text-xl font-black">{selected.doctors_count}</div></div>
                <div className="rounded-xl border border-slate-200 p-3"><div className="text-xs text-slate-500">Chemists / Retailers</div><div className="text-xl font-black">{selected.retailers_count}</div></div>
                <div className="rounded-xl border border-slate-200 p-3"><div className="text-xs text-slate-500">RCPA Visits</div><div className="text-xl font-black">{selected.visits_count}</div></div>
              </div>
            )}

            {mode === "edit" && (
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm"><span className="text-xs text-slate-500">Company Name</span><input value={editName} onChange={(e) => setEditName(e.target.value)} className="mt-1" /></label>
                <label className="text-sm"><span className="text-xs text-slate-500">Code</span><input value={editCode} onChange={(e) => setEditCode(e.target.value)} className="mt-1" /></label>
                <label className="text-sm"><span className="text-xs text-slate-500">Email</span><input value={editEmail} onChange={(e) => setEditEmail(e.target.value)} className="mt-1" /></label>
                <label className="text-sm"><span className="text-xs text-slate-500">Phone</span><input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className="mt-1" /></label>
                <label className="text-sm"><span className="text-xs text-slate-500">GSTIN</span><input value={editGst} onChange={(e) => setEditGst(e.target.value)} className="mt-1" /></label>
                <div className="flex items-end"><Button onClick={() => saveCompany.mutate()} disabled={!editName.trim() || saveCompany.isPending}>Save Company</Button></div>
              </div>
            )}

            {mode === "admin" && (
              <div className="grid gap-3 sm:grid-cols-4">
                <label className="text-sm"><span className="text-xs text-slate-500">Admin Name *</span><input value={admName} onChange={(e) => setAdmName(e.target.value)} className="mt-1" /></label>
                <label className="text-sm"><span className="text-xs text-slate-500">Admin Email *</span><input type="email" value={admEmail} onChange={(e) => setAdmEmail(e.target.value)} className="mt-1" /></label>
                <label className="text-sm"><span className="text-xs text-slate-500">Phone</span><input value={admPhone} onChange={(e) => setAdmPhone(e.target.value)} className="mt-1" /></label>
                <label className="text-sm"><span className="text-xs text-slate-500">Set New Password (optional)</span><input type="password" value={admPassword} onChange={(e) => setAdmPassword(e.target.value)} placeholder="Leave blank to keep" className="mt-1" /></label>
                <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={admActive} onChange={(e) => setAdmActive(e.target.checked)} /> Admin Account Active</label>
                <div className="flex justify-end sm:col-span-2"><Button onClick={() => saveAdmin.mutate()} disabled={!admName.trim() || !admEmail.trim() || saveAdmin.isPending}>Save Tenant Admin</Button></div>
              </div>
            )}

            {mode === "subscription" && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-sm"><span className="text-xs text-slate-500">Subscription Plan</span>
                    <select value={subPlan} onChange={(e) => setSubPlan(e.target.value)} className="mt-1">
                      <option value="trial">Trial</option>
                      <option value="starter">Starter</option>
                      <option value="standard">Standard</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </label>
                  <label className="text-sm"><span className="text-xs text-slate-500">Subscription Status</span>
                    <select value={subStatus} onChange={(e) => setSubStatus(e.target.value)} className="mt-1">
                      <option value="active">Active</option>
                      <option value="trial">Trial</option>
                      <option value="suspended">Suspended</option>
                      <option value="expired">Expired</option>
                    </select>
                  </label>
                  <label className="text-sm"><span className="text-xs text-slate-500">User Limit</span><input type="number" min="1" value={subLimit} onChange={(e) => setSubLimit(e.target.value)} className="mt-1" /></label>
                  <label className="text-sm"><span className="text-xs text-slate-500">Start Date</span><input type="date" value={subStartDate} onChange={(e) => setSubStartDate(e.target.value)} className="mt-1" /></label>
                  <label className="text-sm"><span className="text-xs text-slate-500">Expiry Date</span><input type="date" value={subExpiryDate} onChange={(e) => setSubExpiryDate(e.target.value)} className="mt-1" /></label>
                  <label className="text-sm"><span className="text-xs text-slate-500">Storage Limit (MB)</span><input type="number" min="100" value={subStorageLimit} onChange={(e) => setSubStorageLimit(e.target.value)} className="mt-1" /></label>
                </div>
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Enabled Modules ({subModules.size} selected)</span>
                    <div className="flex gap-2">
                      <Button type="button" size="sm" variant="secondary" onClick={() => setSubModules(new Set(SAAS_MODULES.map((m) => m.key)))}>Select All</Button>
                      <Button type="button" size="sm" variant="secondary" onClick={() => setSubModules(new Set())}>Clear</Button>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-4 md:grid-cols-6">
                    {SAAS_MODULES.map((m) => (
                      <label key={m.key} className="flex items-center gap-1.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={subModules.has(m.key)}
                          onChange={() =>
                            setSubModules((prev) => {
                              const next = new Set(prev);
                              if (next.has(m.key)) next.delete(m.key);
                              else next.add(m.key);
                              return next;
                            })
                          }
                        />
                        {m.label}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button onClick={() => saveSubscription.mutate()} disabled={saveSubscription.isPending}>Save Subscription &amp; Entitlements</Button>
                </div>
              </div>
            )}
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="p-3.5">Company Name</th>
                  <th className="p-3.5">Company Code</th>
                  <th className="p-3.5">Tenant Admin</th>
                  <th className="p-3.5">Email</th>
                  <th className="p-3.5">Plan</th>
                  <th className="p-3.5">Users</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(tenants.data ?? []).map((t) => {
                  const statusKey = !t.is_active ? "suspended" : t.subscription_status;
                  return (
                    <tr key={t.id} className="border-t border-slate-100">
                      <td className="p-3.5 font-bold text-slate-900">{t.name}</td>
                      <td className="p-3.5">{t.code ?? "-"}</td>
                      <td className="p-3.5">{t.admin_user?.name ?? "Unassigned"}</td>
                      <td className="p-3.5">{t.admin_user?.email ?? t.email ?? "-"}</td>
                      <td className="p-3.5 capitalize">{t.subscription_plan}</td>
                      <td className="p-3.5">{t.users_count} / {t.user_limit}</td>
                      <td className="p-3.5"><Badge tone={STATUS_TONE[statusKey] ?? "slate"}>{statusKey}</Badge></td>
                      <td className="p-3.5 text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => openPanel(t, "view")}><Eye size={13} /> View</Button>
                          <Button size="sm" variant="ghost" onClick={() => openPanel(t, "edit")}><Pencil size={13} /> Edit</Button>
                          <Button size="sm" variant="ghost" onClick={() => openPanel(t, "admin")}><KeyRound size={13} /> Manage Admin</Button>
                          <Button size="sm" variant="ghost" onClick={() => openPanel(t, "subscription")}><Sliders size={13} /> Subscription</Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className={t.is_active && t.subscription_status !== "suspended" ? "text-rose-600" : "text-emerald-700"}
                            onClick={() => toggleStatus.mutate(t)}
                          >
                            {t.is_active && t.subscription_status !== "suspended" ? <><ShieldAlert size={13} /> Suspend</> : <><ShieldCheck size={13} /> Activate</>}
                          </Button>
                        </div>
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
