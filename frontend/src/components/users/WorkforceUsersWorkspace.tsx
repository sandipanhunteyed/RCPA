"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Copy,
  Download,
  Edit2,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Power,
  Search,
  Trash2,
  Upload,
  UserRound,
  UsersRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { PhoneActions } from "@/components/ui/PhoneActions";
import { toast } from "@/components/ui/toast";
import { Stepper, type StepperStep } from "@/components/shared/Stepper";
import { api, pageUrl } from "@/lib/api";
import { hasPermission } from "@/lib/permissions";
import { workforceApi } from "@/services/workforceApi";
import type { MasterRecord, Page } from "@/types/master";
import type {
  EmployeeCreatePayload,
  EmployeeImportCommitResponse,
  EmployeeImportMetadata,
  EmployeeImportPreviewResponse,
  EmployeeRecord,
  EmployeeUpdatePayload,
  ManagerHistoryRecord,
  TerritoryHistoryRecord,
  WorkforceFilters,
  WorkforceMasterRecord,
  WorkforceSummary,
} from "@/types/workforce";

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

function formatDate(value?: string | null) {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function titleCase(value?: string | null) {
  if (!value) return "-";
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function territoryLabel(territory?: MasterRecord | null) {
  if (!territory) return "Unassigned";
  const area = String(territory.area ?? territory.name ?? "").trim();
  const city = String(territory.city ?? "").trim();
  const pincode = String(territory.pincode ?? "").trim();
  const line = [area, city].filter(Boolean).join(", ");
  return [line || area || territory.name, pincode ? `- ${pincode}` : ""].join(" ").trim();
}

function employeeTerritoryLabel(employee?: Partial<EmployeeRecord> | null) {
  if (!employee) return "Unassigned";
  const main = employee.territory_name?.trim();
  const zone = employee.zone_name?.trim();
  return [main, zone].filter(Boolean).join(" â€¢ ") || "Unassigned";
}

function employeeDisplayName(employee: { name: string; email?: string | null; employee_code?: string | null }) {
  return {
    primary: employee.name,
    secondary: employee.employee_code || employee.email || "",
  };
}

function isManagerCapable(employee: EmployeeRecord) {
  const code = employee.role_code?.toLowerCase() ?? "";
  return employee.is_active && (code.includes("manager") || code.includes("admin"));
}

function buildEmployeeFilters(filters: WorkforceFilters) {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== ""),
  ) as Record<string, string | boolean>;
}

function SearchableSelect({
  label,
  value,
  onChange,
  options,
  placeholder,
  renderLabel,
  disabled = false,
  allowEmpty = true,
}: {
  label: string;
  value?: string | null;
  onChange: (value: string) => void;
  options: Array<{ id: string; label: string; hint?: string }>;
  placeholder: string;
  renderLabel?: string;
  disabled?: boolean;
  allowEmpty?: boolean;
}) {
  const [term, setTerm] = useState("");
  const filtered = useMemo(() => {
    const query = term.trim().toLowerCase();
    if (!query) return options;
    return options.filter((option) => `${option.label} ${option.hint ?? ""}`.toLowerCase().includes(query));
  }, [options, term]);

  return (
    <div>
      <label>{renderLabel ?? label}</label>
      <input
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        placeholder={`Search ${label.toLowerCase()}`}
        disabled={disabled}
        className="mb-2"
      />
      <select value={value ?? ""} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
        {allowEmpty ? <option value="">{placeholder}</option> : null}
        {filtered.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      {value ? (
        <p className="mt-1 text-xs text-slate-500">
          {options.find((option) => option.id === value)?.hint ?? options.find((option) => option.id === value)?.label}
        </p>
      ) : null}
    </div>
  );
}

function EmployeeImportDialog({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (result: EmployeeImportCommitResponse) => void;
}) {
  const metadata = useQuery({
    queryKey: ["employee-import-metadata"],
    queryFn: () => workforceApi.getImportMetadata(),
    enabled: open,
  });
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<EmployeeImportPreviewResponse | null>(null);

  useEffect(() => {
    if (!open) {
      setFile(null);
      setPreview(null);
      previewMutation.reset();
      commitMutation.reset();
    }
  }, [open]);

  const previewMutation = useMutation({
    mutationFn: (selected: File) => workforceApi.previewImport(selected),
    onSuccess: (result) => {
      setPreview(result);
      toast({
        title: "Preview ready",
        description: `${result.valid_rows} valid rows checked before import.`,
        tone: "success",
      });
    },
    onError: (error) =>
      toast({
        title: "Preview failed",
        description: error instanceof Error ? error.message : "The employee CSV could not be previewed.",
        tone: "error",
      }),
  });

  const commitMutation = useMutation({
    mutationFn: ({ selected, previewToken }: { selected: File; previewToken: string }) =>
      workforceApi.commitImport(selected, previewToken),
    onSuccess: (result) => {
      onImported(result);
      toast({
        title: "Employee import complete",
        description: `${result.created} created, ${result.updated} updated, ${result.skipped} skipped.`,
        tone: "success",
      });
      onClose();
    },
    onError: (error) =>
      toast({
        title: "Import failed",
        description: error instanceof Error ? error.message : "The employee CSV could not be imported.",
        tone: "error",
      }),
  });

  const canCommit = Boolean(preview?.preview_token && file && preview.valid_rows > 0);
  const instructions: Array<{ title: string; items: string[] }> = useMemo(() => {
    const data = metadata.data;
    if (!data) return [];
    return [
      { title: "Required fields", items: data.required_headers },
      { title: "Optional fields", items: data.optional_headers },
      { title: "Validation rules", items: data.validation_rules },
      { title: "Import behavior", items: data.import_behavior },
      { title: "Relation fields", items: data.relation_fields },
      { title: "Example notes", items: data.example_notes },
    ].filter((section) => section.items.length > 0);
  }, [metadata.data]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 py-8">
      <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <h2 className="text-xl font-black text-brand-900">Import Employees from CSV</h2>
            <p className="mt-1 text-sm text-slate-500">
              Preview employee creates and updates before committing any workforce changes.
            </p>
          </div>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>

        <div className="grid gap-5 overflow-y-auto p-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-4">
            <Card className="rounded-2xl border-brand-100 bg-brand-50/50 p-5 shadow-sm">
              <div className="flex items-center gap-2 text-brand-900">
                <FileSpreadsheet size={18} />
                <h3 className="text-base font-black">Instructions</h3>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {instructions.map((section) => (
                  <div key={section.title} className="rounded-xl border border-white/70 bg-white/90 p-4">
                    <h4 className="text-sm font-black text-brand-900">{section.title}</h4>
                    <ul className="mt-2 space-y-1 text-sm text-slate-600">
                      {section.items.map((item) => (
                        <li key={item} className="flex gap-2">
                          <span className="mt-1 text-brand-600">â€¢</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="rounded-2xl p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-brand-900">Download Sample CSV</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    {metadata.data?.sample_filename ?? "employee_master_sample.csv"}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  onClick={() =>
                    workforceApi
                      .downloadSampleCsv()
                      .then(() => toast({ title: "Sample downloaded", tone: "success" }))
                      .catch(() => toast({ title: "Sample download failed", tone: "error" }))
                  }
                >
                  <Download size={16} /> Download Sample
                </Button>
              </div>
              <details className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
                <summary className="cursor-pointer text-sm font-bold text-slate-700">Accepted headers</summary>
                <code className="mt-3 block whitespace-pre-wrap break-all text-xs text-slate-600">
                  {(metadata.data?.accepted_headers ?? []).join(", ")}
                </code>
              </details>
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="rounded-2xl p-5 shadow-sm ring-2 ring-brand-200">
              <h3 className="text-base font-black text-brand-900">Choose CSV</h3>
              <p className="mt-1 text-sm text-slate-500">
                Employee code must be unique. Manager resolves by employee code. Preview does not save anything.
              </p>
              <label className="mt-4 flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center transition hover:border-brand-200 hover:bg-brand-50/40">
                <Upload size={20} className="text-brand-700" />
                <span className="mt-3 text-sm font-bold text-slate-800">Drag and drop CSV here or choose a file</span>
                <span className="mt-1 text-xs text-slate-500">Only `.csv` files are accepted.</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(event) => {
                    const selected = event.target.files?.[0] ?? null;
                    setFile(selected);
                    setPreview(null);
                    event.target.value = "";
                  }}
                />
              </label>
              <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-600">
                {file ? (
                  <div className="space-y-1">
                    <p className="font-bold text-slate-800">{file.name}</p>
                    <p>{(file.size / 1024).toFixed(1)} KB</p>
                    <button
                      type="button"
                      onClick={() => {
                        setFile(null);
                        setPreview(null);
                      }}
                      className="text-sm font-bold text-brand-700 hover:text-brand-900"
                    >
                      Clear selection
                    </button>
                  </div>
                ) : (
                  <p>No CSV selected yet.</p>
                )}
              </div>
            </Card>

            <Card className="rounded-2xl p-5 shadow-sm">
              <h3 className="text-base font-black text-brand-900">Preview Import</h3>
              {preview ? (
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                    {[
                      ["Total rows", preview.total_rows],
                      ["Valid rows", preview.valid_rows],
                      ["Create", preview.created],
                      ["Update", preview.updated],
                      ["Skipped", preview.skipped],
                      ["Failed", preview.failed],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                        <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">{label}</p>
                        <p className="mt-1 text-lg font-black text-brand-900">{value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                    <p className="text-sm font-black text-brand-900">Row-level issues</p>
                    {preview.rows.some((row) => row.errors.length || row.warnings.length) ? (
                      <div className="mt-3 space-y-2">
                        {preview.rows
                          .filter((row) => row.errors.length || row.warnings.length)
                          .map((row) => (
                            <div key={row.row_number} className="rounded-lg border border-slate-100 bg-white px-3 py-2 text-sm text-slate-600">
                              <p className="font-bold text-slate-800">
                                Row {row.row_number} â€¢ {row.action} â€¢ {row.status}
                              </p>
                              {row.errors.map((error, index) => (
                                <p key={`error-${row.row_number}-${index}`} className="mt-1 text-rose-600">
                                  {error.field ? `${error.field}: ` : ""}
                                  {error.message}
                                </p>
                              ))}
                              {row.warnings.map((warning, index) => (
                                <p key={`warning-${row.row_number}-${index}`} className="mt-1 text-amber-700">
                                  {warning}
                                </p>
                              ))}
                            </div>
                          ))}
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-emerald-700">No row-level issues in this preview.</p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">
                  Upload a file and run preview to validate employee codes, email uniqueness, manager references, and territory mappings.
                </p>
              )}
            </Card>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            onClick={() => file && previewMutation.mutate(file)}
            disabled={!file || previewMutation.isPending || commitMutation.isPending}
          >
            <Upload size={16} /> {previewMutation.isPending ? "Previewing..." : "Preview Import"}
          </Button>
          <Button
            onClick={() => file && preview?.preview_token && commitMutation.mutate({ selected: file, previewToken: preview.preview_token })}
            disabled={!canCommit || commitMutation.isPending}
          >
            <Upload size={16} /> {commitMutation.isPending ? "Importing..." : `Import ${preview?.valid_rows ?? 0} Rows`}
          </Button>
        </div>
      </div>
    </div>
  );
}

function PasswordDialog({
  user,
  onClose,
  onSave,
}: {
  user?: EmployeeRecord;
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
        <p className="mt-1 text-sm text-slate-500">Set a new temporary password for {user.name}.</p>
        <div className="mt-4">
          <label>Temporary Password</label>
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

function EmployeeFormDrawer({
  open,
  employee,
  roles,
  divisions,
  designations,
  managers,
  territories,
  canAssignManager,
  canAssignTerritory,
  onClose,
  onSubmit,
}: {
  open: boolean;
  employee?: EmployeeRecord;
  roles: Array<{ id: string; label: string }>;
  divisions: Array<{ id: string; label: string }>;
  designations: Array<{ id: string; label: string }>;
  managers: Array<{ id: string; label: string; hint?: string }>;
  territories: Array<{ id: string; label: string; hint?: string }>;
  canAssignManager: boolean;
  canAssignTerritory: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    profile: EmployeeCreatePayload | EmployeeUpdatePayload;
    manager_id?: string | null;
    territory_id?: string | null;
    effective_from?: string | null;
  }) => void;
}) {
  const emptyValues = () => ({
    name: employee?.name ?? "",
    email: employee?.email ?? "",
    phone: employee?.phone ?? "",
    employee_code: employee?.employee_code ?? "",
    joining_date: employee?.joining_date ?? "",
    employment_status: employee?.employment_status ?? "",
    role_id: employee?.role_id ?? roles[0]?.id ?? "",
    designation_id: employee?.designation_id ?? "",
    division_id: employee?.division_id ?? "",
    work_type: employee?.work_type ?? "",
    manager_id: employee?.manager_id ?? "",
    territory_id: employee?.territory_id ?? "",
    effective_from: new Date().toISOString().slice(0, 10),
    is_active: employee?.is_active ?? true,
    password: "",
  });
  const [values, setValues] = useState(emptyValues);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!open) return;
    setValues(emptyValues());
    setStep(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employee, open, roles]);

  const rolePermissions = useQuery({
    queryKey: ["employee-form-role-permissions", values.role_id],
    queryFn: () => api<Array<{ id: string; code: string; description?: string }>>(`/roles/${values.role_id}/permissions`),
    enabled: open && Boolean(values.role_id),
  });

  if (!open) return null;

  const STEPS: StepperStep[] = [
    { key: "personal", label: "Personal Information" },
    { key: "organization", label: "Organization" },
    { key: "field", label: "Field Assignment" },
    { key: "access", label: "Access" },
    { key: "review", label: "Review and Create" },
  ];

  const selectedRole = roles.find((role) => role.id === values.role_id);
  const selectedManager = managers.find((manager) => manager.id === values.manager_id);
  const selectedTerritory = territories.find((territory) => territory.id === values.territory_id);
  const selectedDesignation = designations.find((designation) => designation.id === values.designation_id);
  const selectedDivision = divisions.find((division) => division.id === values.division_id);

  const stepValid =
    step !== 0 || (values.name.trim() && values.email.trim() && (employee || values.password.length >= 8));

  function handleSubmit() {
    const profile: EmployeeCreatePayload | EmployeeUpdatePayload = {
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim() || null,
      employee_code: values.employee_code.trim() || null,
      role_id: values.role_id,
      designation_id: values.designation_id || null,
      division_id: values.division_id || null,
      work_type: values.work_type || null,
      joining_date: values.joining_date || null,
      employment_status: values.employment_status || null,
      is_active: values.is_active,
    };
    if (!employee) {
      (profile as EmployeeCreatePayload).password = values.password;
    }
    onSubmit({
      profile,
      manager_id: canAssignManager ? values.manager_id || null : undefined,
      territory_id: canAssignTerritory ? values.territory_id || null : undefined,
      effective_from: values.effective_from || null,
    });
  }

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto flex h-full w-full max-w-3xl flex-col overflow-y-auto bg-white shadow-soft">
        <div className="sticky top-0 z-10 space-y-3 border-b border-slate-100 bg-white/95 p-5 backdrop-blur">
          <div>
            <h2 className="text-xl font-black text-brand-900">{employee ? "Edit Employee" : "Add User / Employee"}</h2>
            <p className="mt-1 text-sm text-slate-500">Personal details, organization, field assignment, and access -- in the order you'll fill them.</p>
          </div>
          <Stepper steps={STEPS} activeIndex={step} completedKeys={new Set(STEPS.slice(0, step).map((item) => item.key))} onStepClick={setStep} allowJumpToAny />
        </div>

        <form
          className="flex-1 space-y-5 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (step < STEPS.length - 1) {
              setStep((current) => current + 1);
              return;
            }
            handleSubmit();
          }}
        >
          {step === 0 && (
            <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <h3 className="mb-3 font-black text-brand-900">Personal Information</h3>
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label>Full Name</label>
                  <input value={values.name} onChange={(event) => setValues((current) => ({ ...current, name: event.target.value }))} required />
                </div>
                <div>
                  <label>Email</label>
                  <input type="email" value={values.email} onChange={(event) => setValues((current) => ({ ...current, email: event.target.value }))} required />
                </div>
                <div>
                  <label>Phone</label>
                  <input value={values.phone} onChange={(event) => setValues((current) => ({ ...current, phone: event.target.value }))} />
                  <PhoneActions phone={values.phone} entityType="User" entityName={values.name || "Employee"} compact />
                </div>
                <div>
                  <label>Employee Code</label>
                  <input value={values.employee_code} onChange={(event) => setValues((current) => ({ ...current, employee_code: event.target.value.toUpperCase() }))} />
                </div>
                <div>
                  <label>Joining Date</label>
                  <input type="date" value={values.joining_date} onChange={(event) => setValues((current) => ({ ...current, joining_date: event.target.value }))} />
                </div>
                <div>
                  <label>Employment Status</label>
                  <select value={values.employment_status} onChange={(event) => setValues((current) => ({ ...current, employment_status: event.target.value }))}>
                    <option value="">Select status</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="on_hold">On Hold</option>
                    <option value="resigned">Resigned</option>
                  </select>
                </div>
                {!employee && (
                  <div>
                    <label>Temporary Password</label>
                    <input
                      type="password"
                      minLength={8}
                      value={values.password}
                      onChange={(event) => setValues((current) => ({ ...current, password: event.target.value }))}
                      required
                    />
                  </div>
                )}
              </div>
            </section>
          )}

          {step === 1 && (
            <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <h3 className="mb-3 font-black text-brand-900">Organization</h3>
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label>Role</label>
                  <select value={values.role_id} onChange={(event) => setValues((current) => ({ ...current, role_id: event.target.value }))}>
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>{role.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Designation</label>
                  <select value={values.designation_id} onChange={(event) => setValues((current) => ({ ...current, designation_id: event.target.value }))}>
                    <option value="">Select designation</option>
                    {designations.map((designation) => (
                      <option key={designation.id} value={designation.id}>{designation.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Division</label>
                  <select value={values.division_id} onChange={(event) => setValues((current) => ({ ...current, division_id: event.target.value }))}>
                    <option value="">Select division</option>
                    {divisions.map((division) => (
                      <option key={division.id} value={division.id}>{division.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Work Type</label>
                  <select value={values.work_type} onChange={(event) => setValues((current) => ({ ...current, work_type: event.target.value }))}>
                    <option value="">Select work type</option>
                    <option value="on_field">On Field</option>
                    <option value="office">Office</option>
                    <option value="hybrid">Hybrid</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <SearchableSelect
                    label="Manager"
                    renderLabel="Reporting Manager"
                    value={values.manager_id}
                    onChange={(nextValue) => setValues((current) => ({ ...current, manager_id: nextValue }))}
                    options={managers}
                    placeholder="No manager"
                    disabled={!canAssignManager}
                  />
                </div>
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <h3 className="mb-3 font-black text-brand-900">Field Assignment</h3>
              <p className="mb-3 text-xs text-slate-500">
                Territory is the primary field assignment this system tracks today (with full effective-dated history). Region/Zone/Beat and
                per-retailer assignment aren't yet modeled at the employee level -- assign those via Territories/Beats master data instead.
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                <SearchableSelect
                  label="Territory"
                  renderLabel="Primary Territory"
                  value={values.territory_id}
                  onChange={(nextValue) => setValues((current) => ({ ...current, territory_id: nextValue }))}
                  options={territories}
                  placeholder="No territory"
                  disabled={!canAssignTerritory}
                />
                <div>
                  <label>Effective From</label>
                  <input type="date" value={values.effective_from} onChange={(event) => setValues((current) => ({ ...current, effective_from: event.target.value }))} />
                </div>
              </div>
            </section>
          )}

          {step === 3 && (
            <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <h3 className="mb-3 font-black text-brand-900">Access</h3>
              <p className="mb-3 text-xs text-slate-500">
                Permissions in this system are granted per Role (see Permission Matrix), not per employee. The role selected in Organization
                determines exactly what this account can do -- shown here for confirmation before you finish.
              </p>
              <div className="rounded-xl border border-slate-100 bg-white p-3">
                <p className="text-xs font-black uppercase tracking-wide text-slate-400">Permissions granted by &quot;{selectedRole?.label ?? "-"}&quot;</p>
                {rolePermissions.isLoading ? (
                  <p className="mt-2 text-sm text-slate-500">Loading...</p>
                ) : !rolePermissions.data?.length ? (
                  <p className="mt-2 text-sm text-amber-700">This role currently has no permissions assigned.</p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {rolePermissions.data.map((permission) => (
                      <Badge key={permission.id} tone="slate">{permission.code}</Badge>
                    ))}
                  </div>
                )}
              </div>
              <label className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 text-sm font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={values.is_active}
                  onChange={(event) => setValues((current) => ({ ...current, is_active: event.target.checked }))}
                  className="size-5"
                />
                Active account
              </label>
            </section>
          )}

          {step === 4 && (
            <section className="space-y-3">
              <h3 className="font-black text-brand-900">Review and Create</h3>
              <div className="grid gap-3 md:grid-cols-2">
                <Card className="p-4">
                  <p className="text-xs font-black uppercase tracking-wide text-slate-400">Personal</p>
                  <dl className="mt-2 space-y-1 text-sm text-slate-700">
                    <div><dt className="inline text-slate-400">Name: </dt><dd className="inline font-bold">{values.name || "-"}</dd></div>
                    <div><dt className="inline text-slate-400">Email: </dt><dd className="inline font-bold">{values.email || "-"}</dd></div>
                    <div><dt className="inline text-slate-400">Phone: </dt><dd className="inline font-bold">{values.phone || "-"}</dd></div>
                    <div><dt className="inline text-slate-400">Employee Code: </dt><dd className="inline font-bold">{values.employee_code || "-"}</dd></div>
                    <div><dt className="inline text-slate-400">Joining Date: </dt><dd className="inline font-bold">{values.joining_date || "-"}</dd></div>
                  </dl>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-black uppercase tracking-wide text-slate-400">Organization</p>
                  <dl className="mt-2 space-y-1 text-sm text-slate-700">
                    <div><dt className="inline text-slate-400">Role: </dt><dd className="inline font-bold">{selectedRole?.label ?? "-"}</dd></div>
                    <div><dt className="inline text-slate-400">Designation: </dt><dd className="inline font-bold">{selectedDesignation?.label ?? "-"}</dd></div>
                    <div><dt className="inline text-slate-400">Division: </dt><dd className="inline font-bold">{selectedDivision?.label ?? "-"}</dd></div>
                    <div><dt className="inline text-slate-400">Manager: </dt><dd className="inline font-bold">{selectedManager?.label ?? "None"}</dd></div>
                  </dl>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-black uppercase tracking-wide text-slate-400">Field Assignment</p>
                  <dl className="mt-2 space-y-1 text-sm text-slate-700">
                    <div><dt className="inline text-slate-400">Territory: </dt><dd className="inline font-bold">{selectedTerritory?.label ?? "None"}</dd></div>
                  </dl>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-black uppercase tracking-wide text-slate-400">Access</p>
                  <dl className="mt-2 space-y-1 text-sm text-slate-700">
                    <div><dt className="inline text-slate-400">Status: </dt><dd className="inline font-bold">{values.is_active ? "Active" : "Inactive"}</dd></div>
                    <div><dt className="inline text-slate-400">Permissions: </dt><dd className="inline font-bold">{rolePermissions.data?.length ?? 0} via role</dd></div>
                  </dl>
                </Card>
              </div>
            </section>
          )}

          <div className="sticky bottom-0 -mx-5 flex justify-between gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur">
            <div>
              {step > 0 && (
                <Button type="button" variant="secondary" onClick={() => setStep((current) => current - 1)}>
                  Back
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!stepValid}>
                {step < STEPS.length - 1 ? "Next" : employee ? "Save Employee" : "Create Employee"}
              </Button>
            </div>
          </div>
        </form>
      </aside>
    </div>
  );
}

function AssignmentDialog({
  open,
  title,
  description,
  currentLabel,
  options,
  value,
  effectiveFrom,
  label,
  onChange,
  onEffectiveFromChange,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  description: string;
  currentLabel: string;
  options: Array<{ id: string; label: string; hint?: string }>;
  value?: string | null;
  effectiveFrom: string;
  label: string;
  onChange: (value: string) => void;
  onEffectiveFromChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-white/70 bg-white p-5 shadow-soft">
        <h2 className="text-lg font-black text-brand-900">{title}</h2>
        <p className="mt-1 text-sm text-slate-500">{description}</p>
        <div className="mt-4 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Changing the assignment will close the current primary assignment and create a new assignment-history record.
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label>Current</label>
            <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-600">{currentLabel}</div>
          </div>
          <div>
            <label>Effective From</label>
            <input type="date" value={effectiveFrom} onChange={(event) => onEffectiveFromChange(event.target.value)} />
          </div>
          <div className="md:col-span-2">
            <SearchableSelect
              label={label}
              renderLabel={label}
              value={value}
              onChange={onChange}
              options={options}
              placeholder={`Select ${label.toLowerCase()}`}
            />
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onSubmit}>Save Assignment</Button>
        </div>
      </div>
    </div>
  );
}

function AssignmentHistoryDrawer({
  employee,
  open,
  onClose,
}: {
  employee?: EmployeeRecord;
  open: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"manager" | "territory">("manager");
  const managerHistory = useQuery({
    queryKey: ["employee-manager-history", employee?.id],
    queryFn: () => workforceApi.getManagerHistory(employee!.id),
    enabled: open && !!employee,
  });
  const territoryHistory = useQuery({
    queryKey: ["employee-territory-history", employee?.id],
    queryFn: () => workforceApi.getTerritoryHistory(employee!.id),
    enabled: open && !!employee,
  });

  if (!open || !employee) return null;

  const rows = tab === "manager" ? managerHistory.data ?? [] : territoryHistory.data ?? [];

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-4xl overflow-y-auto bg-white shadow-soft">
        <div className="sticky top-0 z-10 border-b border-slate-100 bg-white/95 p-5 backdrop-blur">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-brand-900">Assignment History</h2>
              <p className="mt-1 text-sm text-slate-500">
                Review manager and territory assignment changes for {employee.name}.
              </p>
            </div>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => setTab("manager")}
              className={`rounded-xl px-4 py-3 text-sm font-black ${tab === "manager" ? "bg-brand-600 text-white" : "bg-slate-50 text-slate-600"}`}
            >
              Manager History
            </button>
            <button
              type="button"
              onClick={() => setTab("territory")}
              className={`rounded-xl px-4 py-3 text-sm font-black ${tab === "territory" ? "bg-brand-600 text-white" : "bg-slate-50 text-slate-600"}`}
            >
              Territory History
            </button>
          </div>
        </div>

        <div className="p-5">
          {(managerHistory.isLoading && tab === "manager") || (territoryHistory.isLoading && tab === "territory") ? (
            <Card className="p-6 text-sm text-slate-500">Loading assignment history...</Card>
          ) : null}
          {(managerHistory.isError && tab === "manager") || (territoryHistory.isError && tab === "territory") ? (
            <Card className="p-6 text-sm text-rose-600">Unable to load assignment history right now.</Card>
          ) : null}
          {!rows.length && !managerHistory.isLoading && !territoryHistory.isLoading ? (
            <Card className="p-6 text-sm text-slate-500">No {tab} assignment history found for this employee yet.</Card>
          ) : null}
          {rows.length ? (
            <div className="overflow-x-auto rounded-2xl border border-slate-100">
              <table className="w-full text-sm">
                <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                  <tr>
                    <th className="p-4">{tab === "manager" ? "Manager" : "Territory"}</th>
                    <th className="p-4">{tab === "manager" ? "Employee Code" : "Area / Coverage"}</th>
                    <th className="p-4">Effective From</th>
                    <th className="p-4">Effective To</th>
                    <th className="p-4">Assigned By</th>
                    <th className="p-4">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {tab === "manager"
                    ? (rows as ManagerHistoryRecord[]).map((row) => (
                        <tr key={row.assignment_id} className="border-t border-slate-100">
                          <td className="p-4 font-bold text-slate-900">{row.manager_name || "No manager"}</td>
                          <td className="p-4 text-slate-600">{row.manager_employee_code || "-"}</td>
                          <td className="p-4 text-slate-600">{formatDateTime(row.effective_from)}</td>
                          <td className="p-4 text-slate-600">{formatDateTime(row.effective_to)}</td>
                          <td className="p-4 text-slate-600">{row.assigned_by_name || "-"}</td>
                          <td className="p-4">
                            <Badge tone={row.is_active ? "green" : "slate"}>{row.is_active ? "Current" : "Closed"}</Badge>
                          </td>
                        </tr>
                      ))
                    : (rows as TerritoryHistoryRecord[]).map((row) => (
                        <tr key={row.assignment_id} className="border-t border-slate-100">
                          <td className="p-4 font-bold text-slate-900">{row.territory_name || "No territory"}</td>
                          <td className="p-4 text-slate-600">{[row.area, row.zone, row.region].filter(Boolean).join(" â€¢ ") || "-"}</td>
                          <td className="p-4 text-slate-600">{formatDateTime(row.effective_from)}</td>
                          <td className="p-4 text-slate-600">{formatDateTime(row.effective_to)}</td>
                          <td className="p-4 text-slate-600">{row.assigned_by_name || "-"}</td>
                          <td className="p-4">
                            <Badge tone={row.is_active ? "green" : "slate"}>{row.is_active ? "Current" : "Closed"}</Badge>
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

export function WorkforceUsersWorkspace({
  canCreate,
  canEdit,
  canDeactivate,
  canAssignManager,
  canAssignTerritory,
  canImport,
  canExport,
  onUserActivity,
  requestedAction,
  requestedUserId,
  onActionHandled,
}: {
  canCreate: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  canAssignManager: boolean;
  canAssignTerritory: boolean;
  canImport: boolean;
  canExport: boolean;
  onUserActivity: (userId: string) => void;
  requestedAction?: "edit" | "assign-manager" | "assign-territory" | "history" | null;
  requestedUserId?: string | null;
  onActionHandled?: () => void;
}) {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<WorkforceFilters>({ size: 50 });
  const [employeeDrawerOpen, setEmployeeDrawerOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeRecord>();
  const [resetEmployee, setResetEmployee] = useState<EmployeeRecord>();
  const [deleteEmployee, setDeleteEmployee] = useState<EmployeeRecord>();
  const [assignManagerEmployee, setAssignManagerEmployee] = useState<EmployeeRecord>();
  const [assignTerritoryEmployee, setAssignTerritoryEmployee] = useState<EmployeeRecord>();
  const [historyEmployee, setHistoryEmployee] = useState<EmployeeRecord>();
  const [managerAssignmentValue, setManagerAssignmentValue] = useState("");
  const [territoryAssignmentValue, setTerritoryAssignmentValue] = useState("");
  const [assignmentEffectiveFrom, setAssignmentEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));

  const summary = useQuery({
    queryKey: ["workforce-summary"],
    queryFn: () => workforceApi.getSummary(),
  });
  const employees = useQuery({
    queryKey: ["employees", filters],
    queryFn: () => workforceApi.listEmployees(filters),
  });
  const roles = useQuery({
    queryKey: ["roles", "workforce"],
    queryFn: () => api<Page<MasterRecord>>(pageUrl("/roles", { size: 200 })),
  });
  const territories = useQuery({
    queryKey: ["territories", "workforce"],
    queryFn: () => api<Page<MasterRecord>>(pageUrl("/territories", { size: 400 })),
  });
  const divisions = useQuery({
    queryKey: ["divisions", "workforce"],
    queryFn: () => workforceApi.listDivisions(),
  });
  const designations = useQuery({
    queryKey: ["designations", "workforce"],
    queryFn: () => workforceApi.listDesignations(),
  });
  const zones = useQuery({
    queryKey: ["zones", "workforce"],
    queryFn: () => workforceApi.listZones(),
  });
  const regions = useQuery({
    queryKey: ["regions", "workforce"],
    queryFn: () => workforceApi.listRegions(),
  });
  const employeesForOptions = useQuery({
    queryKey: ["employee-options"],
    queryFn: () => workforceApi.listEmployees({ size: 200, is_active: true }),
  });
  const sessions = useQuery({
    queryKey: ["auth-sessions", "workforce"],
    queryFn: () => api<Array<{ id: string; user_id: string; created_at: string; is_active: boolean }>>(pageUrl("/auth/sessions", { include_revoked: true })),
  });

  const employeeItems = employees.data?.items ?? [];
  const summaryData: WorkforceSummary | undefined = summary.data;
  const roleOptions = (roles.data?.items ?? []).map((role) => ({ id: role.id, label: role.name }));
  const divisionOptions = (divisions.data?.items ?? []).map((row) => ({ id: row.id, label: row.name }));
  const designationOptions = (designations.data?.items ?? []).map((row) => ({ id: row.id, label: row.name }));
  const territoryOptions = (territories.data?.items ?? []).map((row) => ({
    id: row.id,
    label: String(row.area ?? row.name),
    hint: territoryLabel(row),
  }));
  const managerOptions = (employeesForOptions.data?.items ?? [])
    .filter(isManagerCapable)
    .map((employee) => ({
      id: employee.id,
      label: employee.name,
      hint: [employee.employee_code, employee.role_name].filter(Boolean).join(" â€¢ "),
    }));
  const zoneOptions = (zones.data?.items ?? []).map((row) => ({ id: row.id, label: row.name }));
  const regionOptions = (regions.data?.items ?? []).map((row) => ({ id: row.id, label: row.name }));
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

  useEffect(() => {
    if (!requestedAction || !requestedUserId || !employeeItems.length) return;
    const employee = employeeItems.find((item) => item.id === requestedUserId);
    if (!employee) return;
    const today = new Date().toISOString().slice(0, 10);

    if (requestedAction === "edit") {
      setEditingEmployee(employee);
      setEmployeeDrawerOpen(true);
    }
    if (requestedAction === "assign-manager") {
      setAssignManagerEmployee(employee);
      setManagerAssignmentValue(employee.manager_id ?? "");
      setAssignmentEffectiveFrom(today);
    }
    if (requestedAction === "assign-territory") {
      setAssignTerritoryEmployee(employee);
      setTerritoryAssignmentValue(employee.territory_id ?? "");
      setAssignmentEffectiveFrom(today);
    }
    if (requestedAction === "history") {
      setHistoryEmployee(employee);
    }

    onActionHandled?.();
  }, [employeeItems, onActionHandled, requestedAction, requestedUserId]);

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["employees"] });
    void queryClient.invalidateQueries({ queryKey: ["workforce-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["employee-options"] });
    void queryClient.invalidateQueries({ queryKey: ["auth-sessions", "workforce"] });
    void queryClient.invalidateQueries({ queryKey: ["workforce-hierarchy"] });
    void queryClient.invalidateQueries({ queryKey: ["workforce-hierarchy-detail"] });
  };

  const saveEmployee = useMutation({
    mutationFn: async (payload: {
      profile: EmployeeCreatePayload | EmployeeUpdatePayload;
      manager_id?: string | null;
      territory_id?: string | null;
      effective_from?: string | null;
    }) => {
      const effectiveIso = payload.effective_from ? new Date(`${payload.effective_from}T00:00:00+05:30`).toISOString() : undefined;
      const existing = editingEmployee;
      const result = existing
        ? await workforceApi.updateEmployee(existing.id, payload.profile as EmployeeUpdatePayload)
        : await workforceApi.createEmployee(payload.profile as EmployeeCreatePayload);

      if (canAssignManager && payload.manager_id !== undefined && payload.manager_id !== (existing?.manager_id ?? null)) {
        await workforceApi.assignManager(result.id, { manager_id: payload.manager_id, effective_from: effectiveIso });
      }
      if (canAssignTerritory && payload.territory_id !== undefined && payload.territory_id !== (existing?.territory_id ?? null)) {
        await workforceApi.assignTerritory(result.id, { territory_id: payload.territory_id, effective_from: effectiveIso });
      }
      return result;
    },
    onSuccess: () => {
      setEmployeeDrawerOpen(false);
      setEditingEmployee(undefined);
      refreshAll();
      toast({ title: "Employee saved", tone: "success" });
    },
    onError: (error) =>
      toast({
        title: "Could not save employee",
        description: error instanceof Error ? error.message : "Please review the workforce form.",
        tone: "error",
      }),
  });

  const resetPassword = useMutation({
    mutationFn: ({ employee, password }: { employee: EmployeeRecord; password: string }) =>
      api(`/users/${employee.id}/reset-password`, { method: "POST", body: JSON.stringify({ password }) }),
    onSuccess: () => {
      setResetEmployee(undefined);
      toast({ title: "Password reset", tone: "success" });
    },
    onError: (error) =>
      toast({
        title: "Password reset failed",
        description: error instanceof Error ? error.message : "Please try again.",
        tone: "error",
      }),
  });

  const toggleEmployeeStatus = useMutation({
    mutationFn: (employee: EmployeeRecord) =>
      employee.is_active ? workforceApi.deactivateEmployee(employee.id) : workforceApi.activateEmployee(employee.id),
    onSuccess: () => {
      refreshAll();
      toast({ title: "Employee status updated", tone: "success" });
    },
    onError: (error) =>
      toast({
        title: "Status update failed",
        description: error instanceof Error ? error.message : "Please try again.",
        tone: "error",
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: (employee: EmployeeRecord) => api(`/users/${employee.id}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleteEmployee(undefined);
      refreshAll();
      toast({ title: "Employee deleted", tone: "success" });
    },
    onError: (error) =>
      toast({
        title: "Delete failed",
        description: error instanceof Error ? error.message : "Please try again.",
        tone: "error",
      }),
  });

  const assignManagerMutation = useMutation({
    mutationFn: ({ employeeId, managerId, effectiveFrom }: { employeeId: string; managerId?: string | null; effectiveFrom: string }) =>
      workforceApi.assignManager(employeeId, { manager_id: managerId, effective_from: new Date(`${effectiveFrom}T00:00:00+05:30`).toISOString() }),
    onSuccess: () => {
      setAssignManagerEmployee(undefined);
      setManagerAssignmentValue("");
      refreshAll();
      toast({ title: "Manager assignment updated", tone: "success" });
    },
    onError: (error) =>
      toast({
        title: "Could not assign manager",
        description: error instanceof Error ? error.message : "Please review the manager selection.",
        tone: "error",
      }),
  });

  const assignTerritoryMutation = useMutation({
    mutationFn: ({ employeeId, territoryId, effectiveFrom }: { employeeId: string; territoryId?: string | null; effectiveFrom: string }) =>
      workforceApi.assignTerritory(employeeId, {
        territory_id: territoryId,
        effective_from: new Date(`${effectiveFrom}T00:00:00+05:30`).toISOString(),
      }),
    onSuccess: () => {
      setAssignTerritoryEmployee(undefined);
      setTerritoryAssignmentValue("");
      refreshAll();
      toast({ title: "Territory assignment updated", tone: "success" });
    },
    onError: (error) =>
      toast({
        title: "Could not assign territory",
        description: error instanceof Error ? error.message : "Please review the territory selection.",
        tone: "error",
      }),
  });

  const workTypeOptions = [
    { value: "", label: "All work types" },
    { value: "on_field", label: "On Field" },
    { value: "office", label: "Office" },
    { value: "hybrid", label: "Hybrid" },
  ];

  return (
    <>
      <div className="mb-4 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Card className="p-4">
          <p className="text-xs font-black uppercase text-slate-400">Total Employees</p>
          <p className="mt-2 text-2xl font-black text-brand-900">{summaryData?.total_employees ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-black uppercase text-slate-400">Active Accounts</p>
          <p className="mt-2 text-2xl font-black text-brand-900">{summaryData?.active_accounts ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-black uppercase text-slate-400">Managers</p>
          <p className="mt-2 text-2xl font-black text-brand-900">{summaryData?.managers_count ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-black uppercase text-slate-400">Field Staff</p>
          <p className="mt-2 text-2xl font-black text-brand-900">{summaryData?.field_staff_count ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-black uppercase text-slate-400">Without Manager</p>
          <p className="mt-2 text-2xl font-black text-amber-700">{summaryData?.employees_without_manager ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-black uppercase text-slate-400">Without Territory</p>
          <p className="mt-2 text-2xl font-black text-amber-700">{summaryData?.employees_without_territory ?? 0}</p>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h2 className="section-title">Users & Employees</h2>
              <p className="muted-copy mt-1">
                Manage workforce profiles, reporting managers, primary territories, and employee import/export from one workspace.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canImport ? (
                <Button variant="secondary" onClick={() => workforceApi.downloadSampleCsv().catch(() => toast({ title: "Sample download failed", tone: "error" }))}>
                  <FileSpreadsheet size={16} /> Sample CSV
                </Button>
              ) : null}
              {canImport ? (
                <Button variant="secondary" onClick={() => setImportOpen(true)}>
                  <Upload size={16} /> Import CSV
                </Button>
              ) : null}
              {canExport ? (
                <Button
                  variant="secondary"
                  onClick={() =>
                    workforceApi
                      .exportCsv(filters)
                      .then(() => toast({ title: "Employee export started", tone: "success" }))
                      .catch(() => toast({ title: "Employee export failed", tone: "error" }))
                  }
                >
                  <Download size={16} /> Export CSV
                </Button>
              ) : null}
              {canCreate ? (
                <Button
                  onClick={() => {
                    setEditingEmployee(undefined);
                    setEmployeeDrawerOpen(true);
                  }}
                >
                  <Plus size={16} /> Add User / Employee
                </Button>
              ) : null}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            <label className="normal-case tracking-normal xl:col-span-2">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Search</span>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
                <input
                  className="pl-9"
                  placeholder="Name, email, employee code, phone"
                  value={filters.search ?? ""}
                  onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
                />
              </div>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Role</span>
              <select value={filters.role_id ?? ""} onChange={(event) => setFilters((current) => ({ ...current, role_id: event.target.value || undefined }))}>
                <option value="">All roles</option>
                {roleOptions.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Designation</span>
              <select value={filters.designation_id ?? ""} onChange={(event) => setFilters((current) => ({ ...current, designation_id: event.target.value || undefined }))}>
                <option value="">All designations</option>
                {designationOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Division</span>
              <select value={filters.division_id ?? ""} onChange={(event) => setFilters((current) => ({ ...current, division_id: event.target.value || undefined }))}>
                <option value="">All divisions</option>
                {divisionOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Manager</span>
              <select value={filters.manager_id ?? ""} onChange={(event) => setFilters((current) => ({ ...current, manager_id: event.target.value || undefined }))}>
                <option value="">All managers</option>
                {managerOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Territory</span>
              <select value={filters.territory_id ?? ""} onChange={(event) => setFilters((current) => ({ ...current, territory_id: event.target.value || undefined }))}>
                <option value="">All territories</option>
                {territoryOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Zone</span>
              <select value={filters.zone_id ?? ""} onChange={(event) => setFilters((current) => ({ ...current, zone_id: event.target.value || undefined }))}>
                <option value="">All zones</option>
                {zoneOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Region</span>
              <select value={filters.region_id ?? ""} onChange={(event) => setFilters((current) => ({ ...current, region_id: event.target.value || undefined }))}>
                <option value="">All regions</option>
                {regionOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Work Type</span>
              <select value={filters.work_type ?? ""} onChange={(event) => setFilters((current) => ({ ...current, work_type: event.target.value || undefined }))}>
                {workTypeOptions.map((row) => (
                  <option key={row.value} value={row.value}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Employment Status</span>
              <select value={filters.employment_status ?? ""} onChange={(event) => setFilters((current) => ({ ...current, employment_status: event.target.value || undefined }))}>
                <option value="">All employment statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="on_hold">On Hold</option>
                <option value="resigned">Resigned</option>
              </select>
            </label>
            <label className="normal-case tracking-normal">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Account Status</span>
              <select
                value={filters.is_active === undefined ? "" : filters.is_active ? "true" : "false"}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    is_active: event.target.value === "" ? undefined : event.target.value === "true",
                  }))
                }
              >
                <option value="">All account statuses</option>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end">
            <Button
              variant="secondary"
              onClick={() => setFilters({ size: 50 })}
            >
              Clear Filters
            </Button>
          </div>
        </div>

        {employees.isLoading ? <div className="p-6 text-sm text-slate-500">Loading employees...</div> : null}
        {employees.isError ? <div className="p-6 text-sm text-rose-600">Unable to load the employee directory right now.</div> : null}
        {!employees.isLoading && !employees.isError ? (
          <div className="overflow-x-auto">
            <table className="min-w-[1500px] w-full text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                <tr>
                  <th className="p-4">Employee</th>
                  <th className="p-4">Employee Code</th>
                  <th className="p-4">Role</th>
                  <th className="p-4">Designation</th>
                  <th className="p-4">Division</th>
                  <th className="p-4">Manager</th>
                  <th className="p-4">Territory</th>
                  <th className="p-4">Zone</th>
                  <th className="p-4">Phone</th>
                  <th className="p-4">Work Type</th>
                  <th className="p-4">Employment Status</th>
                  <th className="p-4">Account Status</th>
                  <th className="p-4">Last Login</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {employeeItems.map((employee) => {
                  const display = employeeDisplayName(employee);
                  return (
                    <tr key={employee.id} className="border-t border-slate-100 hover:bg-brand-50/40">
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <div className="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                            <UserRound size={19} />
                          </div>
                          <div>
                            <button type="button" className="text-left" onClick={() => onUserActivity(employee.id)}>
                              <p className="font-black text-slate-900 hover:text-brand-700">{display.primary}</p>
                            </button>
                            <p className="text-xs text-slate-500">{display.secondary || employee.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-4 font-semibold text-slate-700">{employee.employee_code || "-"}</td>
                      <td className="p-4 text-slate-600">{employee.role_name || "-"}</td>
                      <td className="p-4 text-slate-600">{employee.designation_name || "-"}</td>
                      <td className="p-4 text-slate-600">{employee.division_name || "-"}</td>
                      <td className="p-4 text-slate-600">{employee.manager_name || "Unassigned"}</td>
                      <td className="p-4 text-slate-600">{employeeTerritoryLabel(employee)}</td>
                      <td className="p-4 text-slate-600">{employee.zone_name || "-"}</td>
                      <td className="p-4">
                        <p className="text-slate-700">{employee.phone || "No phone"}</p>
                        <PhoneActions phone={employee.phone} entityType="User" entityName={employee.name} compact />
                      </td>
                      <td className="p-4 text-slate-600">{titleCase(employee.work_type)}</td>
                      <td className="p-4">
                        <Badge tone={employee.employment_status === "active" ? "green" : "slate"}>
                          {titleCase(employee.employment_status)}
                        </Badge>
                      </td>
                      <td className="p-4">
                        <Badge tone={employee.is_active ? "green" : "slate"}>{employee.is_active ? "Active" : "Inactive"}</Badge>
                      </td>
                      <td className="p-4 text-slate-500">{formatDateTime(lastLoginByUser[employee.id])}</td>
                      <td className="p-4">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button variant="secondary" onClick={() => onUserActivity(employee.id)}>
                            <Activity size={15} /> View Activity
                          </Button>
                          {canEdit ? (
                            <Button
                              variant="secondary"
                              onClick={() => {
                                setEditingEmployee(employee);
                                setEmployeeDrawerOpen(true);
                              }}
                            >
                              <Edit2 size={15} /> Edit
                            </Button>
                          ) : null}
                          {canAssignManager ? (
                            <Button
                              variant="secondary"
                              onClick={() => {
                                setAssignManagerEmployee(employee);
                                setManagerAssignmentValue(employee.manager_id ?? "");
                                setAssignmentEffectiveFrom(new Date().toISOString().slice(0, 10));
                              }}
                            >
                              <UsersRound size={15} /> Assign Manager
                            </Button>
                          ) : null}
                          {canAssignTerritory ? (
                            <Button
                              variant="secondary"
                              onClick={() => {
                                setAssignTerritoryEmployee(employee);
                                setTerritoryAssignmentValue(employee.territory_id ?? "");
                                setAssignmentEffectiveFrom(new Date().toISOString().slice(0, 10));
                              }}
                            >
                              <UsersRound size={15} /> Assign Territory
                            </Button>
                          ) : null}
                          <Button variant="secondary" onClick={() => setHistoryEmployee(employee)}>
                            <Activity size={15} /> View Assignments
                          </Button>
                          {canEdit ? (
                            <Button variant="secondary" onClick={() => setResetEmployee(employee)}>
                              <KeyRound size={15} /> Reset Password
                            </Button>
                          ) : null}
                          {canDeactivate ? (
                            <Button variant="secondary" onClick={() => toggleEmployeeStatus.mutate(employee)}>
                              <Power size={15} /> {employee.is_active ? "Deactivate" : "Activate"}
                            </Button>
                          ) : null}
                          {canEdit ? (
                            <Button variant="danger" onClick={() => setDeleteEmployee(employee)}>
                              <Trash2 size={15} /> Delete
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!employeeItems.length ? (
                  <tr>
                    <td colSpan={14} className="p-12 text-center">
                      <div className="mx-auto max-w-md">
                        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                          <UsersRound size={22} />
                        </div>
                        <h3 className="mt-4 font-black text-brand-900">No employees found</h3>
                        <p className="mt-1 text-sm text-slate-500">
                          Adjust the workforce filters, import a CSV, or add an employee manually.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>

      <EmployeeFormDrawer
        open={employeeDrawerOpen}
        employee={editingEmployee}
        roles={roleOptions}
        divisions={divisionOptions}
        designations={designationOptions}
        managers={managerOptions.filter((manager) => manager.id !== editingEmployee?.id)}
        territories={territoryOptions}
        canAssignManager={canAssignManager}
        canAssignTerritory={canAssignTerritory}
        onClose={() => {
          setEmployeeDrawerOpen(false);
          setEditingEmployee(undefined);
        }}
        onSubmit={(payload) => saveEmployee.mutate(payload)}
      />

      <AssignmentDialog
        open={Boolean(assignManagerEmployee)}
        title="Assign Manager"
        description="Update the current reporting manager and preserve assignment history."
        currentLabel={assignManagerEmployee?.manager_name || "No manager assigned"}
        label="New Manager"
        options={managerOptions.filter((manager) => manager.id !== assignManagerEmployee?.id)}
        value={managerAssignmentValue}
        effectiveFrom={assignmentEffectiveFrom}
        onChange={setManagerAssignmentValue}
        onEffectiveFromChange={setAssignmentEffectiveFrom}
        onClose={() => setAssignManagerEmployee(undefined)}
        onSubmit={() =>
          assignManagerEmployee &&
          assignManagerMutation.mutate({
            employeeId: assignManagerEmployee.id,
            managerId: managerAssignmentValue || null,
            effectiveFrom: assignmentEffectiveFrom,
          })
        }
      />

      <AssignmentDialog
        open={Boolean(assignTerritoryEmployee)}
        title="Assign Territory"
        description="Update the primary territory while keeping the existing assignment history intact."
        currentLabel={employeeTerritoryLabel(assignTerritoryEmployee)}
        label="New Territory"
        options={territoryOptions}
        value={territoryAssignmentValue}
        effectiveFrom={assignmentEffectiveFrom}
        onChange={setTerritoryAssignmentValue}
        onEffectiveFromChange={setAssignmentEffectiveFrom}
        onClose={() => setAssignTerritoryEmployee(undefined)}
        onSubmit={() =>
          assignTerritoryEmployee &&
          assignTerritoryMutation.mutate({
            employeeId: assignTerritoryEmployee.id,
            territoryId: territoryAssignmentValue || null,
            effectiveFrom: assignmentEffectiveFrom,
          })
        }
      />

      <AssignmentHistoryDrawer
        employee={historyEmployee}
        open={Boolean(historyEmployee)}
        onClose={() => setHistoryEmployee(undefined)}
      />

      <PasswordDialog
        user={resetEmployee}
        onClose={() => setResetEmployee(undefined)}
        onSave={(password) => resetEmployee && resetPassword.mutate({ employee: resetEmployee, password })}
      />

      <EmployeeImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          refreshAll();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteEmployee)}
        title="Delete employee?"
        description="The user will be soft deleted and historical workforce records will remain intact."
        confirmLabel="Delete Employee"
        tone="danger"
        onCancel={() => setDeleteEmployee(undefined)}
        onConfirm={() => deleteEmployee && deleteMutation.mutate(deleteEmployee)}
      />
    </>
  );
}


