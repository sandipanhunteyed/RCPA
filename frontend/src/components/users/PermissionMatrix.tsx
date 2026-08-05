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
  { group: "Masters", modules: ["retailers", "doctors", "hospitals", "products", "product_prices", "competitors", "territories", "users"] },
  { group: "Operations", modules: ["survey", "attendance", "orders", "leave_requests", "master_requests", "notifications", "reminders", "workforce"] },
  { group: "Reports", modules: ["reports"] },
  { group: "Configuration", modules: ["templates", "roles", "settings", "audit_logs"] },
];

/** Modules the earlier matrix already showed but the new spec's groups don't name. Kept in
 * their own group instead of silently dropped, so no previously-visible permission disappears. */
const OTHER_MODULES = ["dashboard", "imports", "exports", "profile", "specialities", "degrees"];

/** Masters the sidebar and Operations menu both name that have no dedicated permission codes
 * in the backend at all (confirmed against app/seed.py and every router's require_permissions
 * calls) -- access to these is gated purely by role (Admin-only, or role-coded for Retailer
 * Visits). Shown as read-only rows so the matrix stays honest about what a toggle would and
 * wouldn't change, instead of rendering checkboxes with no effect. */
const ROLE_GATED_ONLY: { module: string; label: string; note: string }[] = [
  { module: "beats", label: "Beats", note: "Admin role required. No separate permission codes exist for Beats yet." },
  { module: "retailer_visits", label: "Retail Visits", note: "Controlled by role (Admin / Manager / Field Staff), not by a permission toggle." },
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

const MR_MODULES = new Set(["survey", "retailers", "doctors", "hospitals", "competitors", "territories", "notifications", "reminders", "profile", "master_requests"]);
const MR_ACTIONS = new Set(["view", "create", "acknowledge", "complete", "view_own", "edit_own", "submit", "cancel"]);
const MANAGER_MODULES = new Set(["survey", "retailers", "doctors", "hospitals", "competitors", "territories", "specialities", "degrees", "notifications", "reminders", "reports", "workforce", "master_requests"]);
const MANAGER_ACTIONS = new Set(["view", "create", "edit", "export", "assign", "acknowledge", "complete", "recommend", "view_own", "view_team", "view_hierarchy"]);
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
              className={`w-full rounded-2xl border px-4 py-3 text-left transition ${selectedRoleId === role.id ? "border-brand-200 bg-brand-50 dark:border-brand-900/60 dark:bg-brand-950/50" : "border-slate-100 bg-white hover:bg-slate-50 dark:border-line dark:bg-surface dark:hover:bg-surface-muted"}`}
            >
              <p className="font-black text-brand-900 dark:text-brand-200">{role.name}</p>
              {role.description ? <p className="text-xs text-slate-500">{role.description}</p> : null}
            </button>
          ))}
        </div>
      </Card>

      <div className="space-y-4">
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-black uppercase tracking-wide text-slate-400">Presets</p>
            {dirty && (
              <span className="flex items-center gap-2">
                <Badge tone="amber">Unsaved changes</Badge>
                <button type="button" onClick={resetToSaved} className="text-xs font-black text-brand-700 underline">
                  Reset to Role Defaults
                </button>
              </span>
            )}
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
              const gatedRows = (group === "Masters" || group === "Operations"
                ? ROLE_GATED_ONLY.filter((item) => (group === "Masters" ? item.module === "beats" : item.module === "retailer_visits"))
                : []
              ).filter((item) => matchesSearch(item.module));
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
