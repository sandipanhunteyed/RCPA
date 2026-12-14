"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export type PermissionRecord = { id: string; code: string; description?: string };
export type MatrixRole = { id: string; name: string; description?: string };

/** Business-facing groupings for the modules that have real, backend-enforced permission
 * codes. A module only shows up here if `/permissions` can actually return codes for it --
 * nothing in this file invents a code that doesn't exist in the backend's permission table. */
const MODULE_GROUPS: { group: string; modules: string[] }[] = [
  { group: "Masters", modules: ["retailers", "doctors", "hospitals", "products", "product_prices", "competitors", "territories", "specialities", "degrees", "users"] },
  { group: "Operations", modules: ["survey", "attendance", "orders", "leave_requests", "master_requests", "nearby", "location_intelligence", "location_quality", "notifications", "reminders", "workforce"] },
  { group: "Reports", modules: ["reports"] },
  { group: "Configuration", modules: ["templates", "roles", "settings", "audit_logs"] },
];

/** Modules the earlier matrix already showed but the new spec's groups don't name. Kept in
 * their own group instead of silently dropped, so no previously-visible permission disappears. */
const OTHER_MODULES = ["dashboard", "imports", "exports", "profile"];

/** Masters the sidebar and Operations menu both name that have no dedicated permission codes
 * in the backend at all (confirmed against app/seed.py and every router's require_permissions
 * calls) -- access to these is gated purely by role (Admin-only, or role-coded for Retailer
 * Visits). Shown as read-only rows so the matrix stays honest about what a toggle would and
 * wouldn't change, instead of rendering checkboxes with no effect. */
const ROLE_GATED_ONLY: { group: "Masters" | "Operations"; module: string; label: string; note: string }[] = [
  { group: "Masters", module: "beats", label: "Beats", note: "Admin role required. No separate permission codes exist for Beats yet." },
  { group: "Operations", module: "retailer_visits", label: "Retail Visits", note: "Controlled by role (Admin / Manager / Field Staff), not by a permission toggle." },
  { group: "Operations", module: "advertisements", label: "Advertisements & Campaigns", note: "Controlled by role (Admin / Super Admin only)." },
  { group: "Operations", module: "hrm_portal", label: "HRM Portal (TA/Expenses, Payroll, HR Settings, Device IMEI)", note: "Controlled by role (Admin / Manager for team HR; Field Staff for own attendance & leave)." },
  { group: "Operations", module: "party_billing", label: "Party Billing & Stock Inventory", note: "Controlled by role (Admin / Manager for billing, inventory & payments)." },
  { group: "Operations", module: "mr_targets", label: "MR Targets", note: "Admin / Manager assign targets; Field Staff can view their own targets." },
  { group: "Operations", module: "doctor_operations", label: "Campaign Doctor & Doctor BRF", note: "Available to Admin, Manager, and Field Staff." },
];

const ACTION_COLUMNS: { key: string; label: string }[] = [
  { key: "view", label: "View" },
  { key: "create", label: "Create" },
  { key: "edit", label: "Edit" },
  { key: "delete", label: "Delete" },
  { key: "approve", label: "Approve" },
  { key: "review", label: "Review" },
  { key: "import", label: "Import" },
  { key: "export", label: "Export" },
  { key: "assign", label: "Assign" },
  { key: "manage", label: "All Permissions" },
];

function moduleLabel(module: string) {
  return module.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export type PresetKey = "administrator" | "manager" | "mr" | "order_fulfilment" | "read_only" | "custom";

const PRESETS: { key: PresetKey; label: string }[] = [
  { key: "administrator", label: "Administrator" },
  { key: "manager", label: "Manager" },
  { key: "mr", label: "Medical Representative" },
  { key: "order_fulfilment", label: "Order Fulfilment User" },
  { key: "read_only", label: "Read Only" },
  { key: "custom", label: "Custom" },
];

const SIMPLE_AREAS: { key: string; label: string; desc: string; modules: string[]; workflow?: boolean }[] = [
  { key: "attendance", label: "Attendance (MR Submit → Admin Unlock)", desc: "MR submits GPS+IMEI attendance; Admin reviews & unlocks", modules: ["attendance"], workflow: true },
  { key: "leave", label: "Leave (MR Submit → Admin Approve)", desc: "MR applies for leave; Admin/Manager approves or rejects", modules: ["leave_requests"], workflow: true },
  { key: "master_requests", label: "Master Requests (MR Request → Admin Approve)", desc: "MR requests new Doctor/Retailer/Hospital; Admin approves", modules: ["master_requests"], workflow: true },
  { key: "doctors", label: "Doctors, Chambers & Hospitals", desc: "Doctor master, multiple chambers, hospitals & specialities", modules: ["doctors", "hospitals", "specialities", "degrees"] },
  { key: "retailers", label: "Retailers & Territories", desc: "Chemists/parties and territory assignments", modules: ["retailers", "territories"] },
  { key: "survey", label: "Field Visits & RCPA Surveys", desc: "MR visit logging, competitor & prescription surveys", modules: ["survey", "competitors"] },
  { key: "nearby", label: "Nearby & Location Quality", desc: "Nearby doctors/retailers & geofence verification", modules: ["nearby", "location_intelligence", "location_quality"] },
  { key: "orders", label: "Orders & Commercial", desc: "Order management, confirmation & billing access", modules: ["orders"] },
  { key: "products", label: "Products & Pricing", desc: "Product master & PTR/PTS/MRP price lists", modules: ["products", "product_prices"] },
  { key: "reminders", label: "Reminders & Notifications", desc: "Staff reminders and alert notifications", modules: ["reminders", "notifications"] },
  { key: "reports", label: "Dashboard, Reports & Exports", desc: "Analytics dashboard, CSV/PDF reports & imports", modules: ["dashboard", "reports", "exports", "imports"] },
  { key: "admin", label: "Users, Roles, Audit Logs & Settings", desc: "User accounts, role matrix, templates & audit trail", modules: ["users", "roles", "settings", "templates", "audit_logs", "workforce", "profile"] },
];

const MR_MODULES = new Set(["survey", "retailers", "doctors", "hospitals", "competitors", "territories", "nearby", "notifications", "reminders", "profile", "master_requests"]);
const MR_ACTIONS = new Set(["view", "create", "acknowledge", "complete", "view_own", "edit_own", "submit", "cancel"]);
const MANAGER_MODULES = new Set(["survey", "retailers", "doctors", "hospitals", "products", "product_prices", "competitors", "territories", "specialities", "degrees", "nearby", "location_quality", "notifications", "reminders", "reports", "workforce", "master_requests", "orders", "attendance", "leave_requests"]);
const MANAGER_ACTIONS = new Set(["view", "create", "edit", "export", "assign", "acknowledge", "complete", "recommend", "review", "manage", "view_own", "view_team", "view_hierarchy"]);
/** Order fulfilment is deliberately narrow -- just enough to see orders and their fulfilment
 * status, plus enough attendance visibility to know who's on the floor today. */
const ORDER_FULFILMENT_CODES = new Set(["orders.view", "orders.manage", "attendance.view"]);

/** Presets are a starting point computed from whatever real codes exist, never a hardcoded
 * fake list -- so they stay correct even as the backend's permission set grows. Admins can
 * always adjust the checkboxes afterward; nothing here is saved until Save Permissions runs. */
export function applyPreset(preset: PresetKey, allCodes: string[]): string[] | null {
  if (preset === "custom") return null;
  if (preset === "administrator") return allCodes;
  if (preset === "read_only") return allCodes.filter((code) => code.endsWith(".view"));
  if (preset === "order_fulfilment") return allCodes.filter((code) => ORDER_FULFILMENT_CODES.has(code));
  if (preset === "mr") {
    return allCodes.filter((code) => {
      const [module, action] = code.split(".");
      return MR_MODULES.has(module) && MR_ACTIONS.has(action);
    });
  }
  return allCodes.filter((code) => {
    const [module, action] = code.split(".");
    return MANAGER_MODULES.has(module) && MANAGER_ACTIONS.has(action);
  });
}

function ModuleRow({
  module,
  codesByAction,
  selected,
  onToggle,
  onToggleRow,
}: {
  module: string;
  codesByAction: Map<string, string>;
  selected: Set<string>;
  onToggle: (code: string, checked: boolean) => void;
  onToggleRow: (codes: string[], checked: boolean) => void;
}) {
  const rowCodes = Array.from(codesByAction.values());
  const rowAllSelected = rowCodes.length > 0 && rowCodes.every((code) => selected.has(code));
  return (
    <tr className="border-t border-slate-100">
      <td className="p-3">
        <label className="flex items-center gap-2 font-bold text-slate-900">
          <input
            type="checkbox"
            className="size-4"
            checked={rowAllSelected}
            onChange={(event) => onToggleRow(rowCodes, event.target.checked)}
            title={`Select every action for ${moduleLabel(module)}`}
          />
          {moduleLabel(module)}
        </label>
      </td>
      {ACTION_COLUMNS.map((column) => {
        const code = codesByAction.get(column.key);
        return (
          <td key={column.key} className="p-3 text-center">
            {code ? (
              <input
                type="checkbox"
                className="size-4"
                checked={selected.has(code)}
                onChange={(event) => onToggle(code, event.target.checked)}
                aria-label={`Toggle ${code}`}
              />
            ) : (
              <span className="text-slate-300">-</span>
            )}
          </td>
        );
      })}
    </tr>
  );
}

export function PermissionMatrix({
  roles,
  selectedRoleId,
  onSelectRole,
  allPermissions,
  selectedCodes,
  savedCodes,
  onChange,
  onSave,
  saving,
  loading,
}: {
  roles: MatrixRole[];
  selectedRoleId?: string;
  onSelectRole: (roleId: string) => void;
  allPermissions: PermissionRecord[];
  selectedCodes: Set<string>;
  /** The role's currently-persisted permission set, used for the unsaved-changes indicator
   * and "Reset to Role Defaults" -- distinct from `selectedCodes`, the in-progress working set. */
  savedCodes: Set<string>;
  onChange: (codes: Set<string>) => void;
  onSave: () => void;
  saving: boolean;
  loading: boolean;
}) {
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set(["Masters", "Operations", "Reports", "Configuration"]));
  const [preset, setPreset] = useState<PresetKey>("custom");
  const [moduleSearch, setModuleSearch] = useState("");
  const [advancedMode, setAdvancedMode] = useState(false);
  const searchTerm = moduleSearch.trim().toLowerCase();
  const isSearching = searchTerm.length > 0;

  function matchesSearch(module: string) {
    return !searchTerm || moduleLabel(module).toLowerCase().includes(searchTerm);
  }

  const byModule = useMemo(() => {
    const map = new Map<string, Map<string, string>>();
    for (const permission of allPermissions) {
      const [module, action] = permission.code.split(".");
      if (!action) continue;
      if (!map.has(module)) map.set(module, new Map());
      map.get(module)!.set(action, permission.code);
    }
    return map;
  }, [allPermissions]);

  const allCodes = useMemo(() => allPermissions.map((permission) => permission.code), [allPermissions]);
  const namedModules = new Set(MODULE_GROUPS.flatMap((group) => group.modules));
  const leftoverModules = useMemo(() => Array.from(byModule.keys()).filter((module) => !namedModules.has(module) && !OTHER_MODULES.includes(module)), [byModule, namedModules]);

  const dirty = selectedCodes.size !== savedCodes.size || Array.from(selectedCodes).some((code) => !savedCodes.has(code));

  function toggle(code: string, checked: boolean) {
    const next = new Set(selectedCodes);
    if (checked) next.add(code);
    else next.delete(code);
    setPreset("custom");
    onChange(next);
  }

  function toggleRow(codes: string[], checked: boolean) {
    const next = new Set(selectedCodes);
    codes.forEach((code) => (checked ? next.add(code) : next.delete(code)));
    setPreset("custom");
    onChange(next);
  }

  /** Selects/clears one action (e.g. "Delete") across every module currently visible in the
   * matrix -- not just the modules in one group -- so a single header checkbox behaves the
   * way an admin expects ("give everyone Export rights"), not group-scoped. */
  function toggleColumn(actionKey: string, checked: boolean) {
    const codes = Array.from(byModule.values()).map((actions) => actions.get(actionKey)).filter((code): code is string => Boolean(code));
    const next = new Set(selectedCodes);
    codes.forEach((code) => (checked ? next.add(code) : next.delete(code)));
    setPreset("custom");
    onChange(next);
  }

  function resetToSaved() {
    setPreset("custom");
    onChange(new Set(savedCodes));
  }

  function toggleGroup(group: string) {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }

  function handlePreset(key: PresetKey) {
    setPreset(key);
    const codes = applyPreset(key, allCodes);
    if (codes) onChange(new Set(codes));
  }

  function columnHeaderCheckbox(actionKey: string) {
    const codes = Array.from(byModule.values()).map((actions) => actions.get(actionKey)).filter((code): code is string => Boolean(code));
    if (!codes.length) return null;
    const allSelected = codes.every((code) => selectedCodes.has(code));
    return (
      <input
        type="checkbox"
        className="size-4"
        checked={allSelected}
        onChange={(event) => toggleColumn(actionKey, event.target.checked)}
        title={`Select this action for every module`}
      />
    );
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[300px_1fr]">
      <Card className="p-4">
        <h2 className="section-title">Role Selector</h2>
        <p className="muted-copy mt-1">Choose a role to review and save its permissions.</p>
        <div className="mt-4 space-y-2">
          {roles.map((role) => (
            <button
              key={role.id}
              onClick={() => {
                onSelectRole(role.id);
                setPreset("custom");
              }}
              className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition ${selectedRoleId === role.id ? "border-blue-500 bg-blue-50 text-blue-900" : "border-slate-200 bg-white hover:bg-slate-50 text-slate-900"}`}
            >
              <p className="text-sm font-semibold text-slate-900">{role.name}</p>
              {role.description ? <p className="text-xs text-slate-500">{role.description}</p> : null}
            </button>
          ))}
        </div>
      </Card>

      <div className="space-y-4">
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-black uppercase tracking-wide text-slate-400">Presets</p>
            <div className="flex items-center gap-3">
              {dirty && !loading && (
                <span className="flex items-center gap-2">
                  <Badge tone="amber">Unsaved changes</Badge>
                  <button type="button" onClick={resetToSaved} className="text-xs font-black text-brand-700 underline">
                    Reset to Role Defaults
                  </button>
                </span>
              )}
              <button
                type="button"
                onClick={() => setAdvancedMode((v) => !v)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {advancedMode ? "Simple View" : "Advanced Matrix"}
              </button>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESETS.map((item) => (
              <button
                key={item.key}
                type="button"
                disabled={!selectedRoleId || item.key === "custom"}
                onClick={() => handlePreset(item.key)}
                className={`rounded-xl px-3 py-2 text-xs font-black transition disabled:cursor-not-allowed disabled:opacity-40 ${preset === item.key ? "bg-brand-600 text-white" : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">Presets pre-select a sensible starting point from the module actions below. Adjust anything before saving.</p>
        </Card>

        {!selectedRoleId ? (
          <Card className="p-6 text-sm text-slate-500">Select a role to load its permissions.</Card>
        ) : loading ? (
          <Card className="p-6 text-sm text-slate-500">Loading permissions...</Card>
        ) : !advancedMode ? (
          <>
            <Card className="overflow-hidden p-0">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-sm font-semibold text-slate-900">Simple Module Access</p>
                <p className="text-xs text-slate-600">Pick No Access, View Only / MR Submit, or Full Access / Admin Approve per section, then click Save Permissions.</p>
              </div>
              <div className="divide-y divide-slate-100">
                {SIMPLE_AREAS.map((area) => {
                  const areaCodes = allCodes.filter((c) => area.modules.includes(c.split(".")[0]));
                  const viewCodes = areaCodes.filter((c) => c.endsWith(".view") || c.endsWith(".view_own") || c.endsWith(".view_team") || c.endsWith(".view_hierarchy"));
                  const selectedCount = areaCodes.filter((c) => selectedCodes.has(c)).length;
                  const level =
                    areaCodes.length > 0 && selectedCount === areaCodes.length
                      ? "full"
                      : selectedCount === 0
                      ? "none"
                      : viewCodes.length > 0 && selectedCount === viewCodes.length && viewCodes.every((c) => selectedCodes.has(c))
                      ? "view"
                      : "custom";

                  const setAreaLevel = (target: "none" | "view" | "full") => {
                    const next = new Set(selectedCodes);
                    areaCodes.forEach((c) => next.delete(c));
                    if (target === "view") {
                      (viewCodes.length ? viewCodes : areaCodes.slice(0, 1)).forEach((c) => next.add(c));
                    } else if (target === "full") {
                      areaCodes.forEach((c) => next.add(c));
                    }
                    setPreset("custom");
                    onChange(next);
                  };

                  return (
                    <div key={area.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{area.label}</span>
                          {level === "custom" && (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                              Custom ({selectedCount}/{areaCodes.length})
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{area.desc}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setAreaLevel("none")}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            level === "none" ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          No Access
                        </button>
                        <button
                          type="button"
                          onClick={() => setAreaLevel("view")}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            level === "view" ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {area.workflow ? "MR Submit / Own" : "View Only"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAreaLevel("full")}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            level === "full" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {area.workflow ? "Admin Approve & Manage" : "Full Access"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-black uppercase tracking-wide text-slate-400 mb-2">Role-Controlled Sections</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {ROLE_GATED_ONLY.map((item) => (
                  <div key={item.module} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                    <div className="text-xs font-bold text-slate-800">{item.label}</div>
                    <div className="text-[11px] text-slate-500">{item.note}</div>
                  </div>
                ))}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-slate-500">
                  <Badge tone="green">{selectedCodes.size}</Badge> permission{selectedCodes.size === 1 ? "" : "s"} selected of {allPermissions.length} available.
                </p>
                <Button disabled={saving} onClick={onSave}>
                  {saving ? "Saving..." : "Save Permissions"}
                </Button>
              </div>
            </Card>
          </>
        ) : (
          <>
            <Card className="p-3">
              <label className="relative block max-w-sm normal-case tracking-normal">
                <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
                <input className="pl-9" placeholder="Search modules..." value={moduleSearch} onChange={(event) => setModuleSearch(event.target.value)} aria-label="Search modules" />
              </label>
            </Card>

            {MODULE_GROUPS.map(({ group, modules }) => {
              const present = modules.filter((module) => byModule.has(module) && matchesSearch(module));
              const gatedRows = ROLE_GATED_ONLY.filter((item) => item.group === group && matchesSearch(item.module));
              if (isSearching && !present.length && !gatedRows.length) return null;
              const open = isSearching || openGroups.has(group);
              return (
                <Card key={group} className="overflow-hidden p-0">
                  <button type="button" onClick={() => toggleGroup(group)} className="flex w-full items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3 text-left dark:border-line dark:bg-surface-muted/70">
                    <span className="font-black text-brand-900 dark:text-brand-200">{group}</span>
                    <ChevronDown size={18} className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
                  </button>
                  {open && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[860px] text-sm">
                        <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 dark:bg-surface">
                          <tr>
                            <th className="p-3">Module</th>
                            {ACTION_COLUMNS.map((column) => (
                              <th key={column.key} className="p-3 text-center">
                                <span className="flex flex-col items-center gap-1">
                                  {column.label}
                                  {columnHeaderCheckbox(column.key)}
                                </span>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {present.map((module) => (
                            <ModuleRow key={module} module={module} codesByAction={byModule.get(module)!} selected={selectedCodes} onToggle={toggle} onToggleRow={toggleRow} />
                          ))}
                          {gatedRows.map((item) => (
                            <tr key={item.module} className="border-t border-slate-100 bg-slate-50/50 dark:border-line dark:bg-surface-muted/40">
                              <td className="p-3 font-bold text-slate-500 dark:text-ink-muted">{item.label}</td>
                              <td className="p-3 text-slate-400" colSpan={ACTION_COLUMNS.length}>
                                <span className="text-xs italic">{item.note}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              );
            })}

            {(() => {
              const otherModules = [...OTHER_MODULES, ...leftoverModules].filter((module) => byModule.has(module) && matchesSearch(module));
              if (isSearching && !otherModules.length) return null;
              const open = isSearching || openGroups.has("Other");
              return (
                <Card className="overflow-hidden p-0">
                  <button type="button" onClick={() => toggleGroup("Other")} className="flex w-full items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3 text-left dark:border-line dark:bg-surface-muted/70">
                    <span className="font-black text-brand-900 dark:text-brand-200">Other</span>
                    <ChevronDown size={18} className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
                  </button>
                  {open && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[860px] text-sm">
                        <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 dark:bg-surface">
                          <tr>
                            <th className="p-3">Module</th>
                            {ACTION_COLUMNS.map((column) => (
                              <th key={column.key} className="p-3 text-center">
                                <span className="flex flex-col items-center gap-1">
                                  {column.label}
                                  {columnHeaderCheckbox(column.key)}
                                </span>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {otherModules.map((module) => (
                            <ModuleRow key={module} module={module} codesByAction={byModule.get(module)!} selected={selectedCodes} onToggle={toggle} onToggleRow={toggleRow} />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              );
            })()}

            {isSearching && MODULE_GROUPS.every(({ modules }) => !modules.some((module) => byModule.has(module) && matchesSearch(module))) && ![...OTHER_MODULES, ...leftoverModules].some((module) => byModule.has(module) && matchesSearch(module)) && (
              <Card className="p-6 text-center text-sm text-slate-500 dark:text-ink-muted">No modules match &quot;{moduleSearch}&quot;.</Card>
            )}

            <Card className="p-4">
              <p className="text-xs font-black uppercase tracking-wide text-slate-400 mb-2">Role-Controlled Sections</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {ROLE_GATED_ONLY.map((item) => (
                  <div key={item.module} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                    <div className="text-xs font-bold text-slate-800">{item.label}</div>
                    <div className="text-[11px] text-slate-500">{item.note}</div>
                  </div>
                ))}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-slate-500">
                  <Badge tone="green">{selectedCodes.size}</Badge> permission{selectedCodes.size === 1 ? "" : "s"} selected of {allPermissions.length} available.
                </p>
                <Button disabled={saving} onClick={onSave}>
                  {saving ? "Saving..." : "Save Permissions"}
                </Button>
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
