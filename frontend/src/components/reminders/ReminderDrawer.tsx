"use client";

import { useEffect, useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { CalendarClock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { MasterRecord, Page } from "@/types/master";
import type { ReminderAssignment, ReminderCategory, ReminderPayload, ReminderPriority, ReminderRecord, ReminderStatus } from "@/types/reminder";

const categoryOptions: Array<{ value: ReminderCategory; label: string }> = [
  { value: "general", label: "General" },
  { value: "survey", label: "Survey" },
  { value: "doctor_visit", label: "Doctor Visit" },
  { value: "retailer_followup", label: "Retailer Follow-up" },
  { value: "hospital_visit", label: "Hospital Visit" },
  { value: "meeting", label: "Meeting" },
  { value: "tour_plan", label: "Tour Plan" },
  { value: "expense", label: "Expense" },
  { value: "sample_distribution", label: "Sample Distribution" },
  { value: "attendance", label: "Attendance" },
  { value: "leave", label: "Leave" },
  { value: "training", label: "Training" },
  { value: "product", label: "Product" },
  { value: "compliance", label: "Compliance" },
  { value: "custom", label: "Custom" },
];

const priorityOptions: Array<{ value: ReminderPriority; label: string }> = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

const repeatOptions = [
  { value: "", label: "Never" },
  { value: "FREQ=DAILY", label: "Daily" },
  { value: "FREQ=WEEKLY", label: "Weekly" },
  { value: "FREQ=MONTHLY", label: "Monthly" },
  { value: "FREQ=YEARLY", label: "Yearly" },
];

function toDateTimeLocal(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  const shifted = new Date(date.getTime() - offset * 60000);
  return shifted.toISOString().slice(0, 16);
}

function toIso(value: string) {
  return value ? new Date(value).toISOString() : undefined;
}

function toggleId(list: string[], id: string) {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export function ReminderDrawer({
  open,
  reminder,
  onClose,
  onSave,
}: {
  open: boolean;
  reminder?: ReminderRecord;
  onClose: () => void;
  onSave: (payload: ReminderPayload) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ReminderCategory>("general");
  const [priority, setPriority] = useState<ReminderPriority>("normal");
  const [startAt, setStartAt] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [recurrenceRule, setRecurrenceRule] = useState("");
  const [recurrenceEndAt, setRecurrenceEndAt] = useState("");
  const [requiresAcknowledgement, setRequiresAcknowledgement] = useState(false);
  const [actionUrl, setActionUrl] = useState("");
  const [deliveryChannels, setDeliveryChannels] = useState<string[]>(["in_app"]);
  const [allCompanyUsers, setAllCompanyUsers] = useState(false);
  const [userIds, setUserIds] = useState<string[]>([]);
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [territoryIds, setTerritoryIds] = useState<string[]>([]);

  const lookups = useQueries({
    queries: [
      { queryKey: ["reminder-users"], queryFn: () => api<Page<MasterRecord>>("/users?size=200"), enabled: open },
      { queryKey: ["reminder-roles"], queryFn: () => api<Page<MasterRecord>>("/roles?size=200"), enabled: open },
      { queryKey: ["reminder-territories"], queryFn: () => api<Page<MasterRecord>>("/territories?size=200"), enabled: open },
    ],
  });

  const users = lookups[0].data?.items ?? [];
  const roles = lookups[1].data?.items ?? [];
  const territories = lookups[2].data?.items ?? [];

  useEffect(() => {
    if (!open) return;
    setTitle(reminder?.title ?? "");
    setDescription(reminder?.description ?? "");
    setCategory(reminder?.category ?? "general");
    setPriority(reminder?.priority ?? "normal");
    setStartAt(toDateTimeLocal(reminder?.start_at));
    setDueAt(toDateTimeLocal(reminder?.due_at));
    setTimezone(reminder?.timezone ?? "Asia/Kolkata");
    setRecurrenceRule(reminder?.recurrence_rule ?? "");
    setRecurrenceEndAt(toDateTimeLocal(reminder?.recurrence_end_at));
    setRequiresAcknowledgement(reminder?.requires_acknowledgement ?? false);
    setActionUrl(reminder?.action_url ?? "");
    setDeliveryChannels(reminder?.delivery_channels?.length ? reminder.delivery_channels : ["in_app"]);
    setAllCompanyUsers(Boolean(reminder?.assignments?.some((item) => item.assignment_type === "all_company_users")));
    setUserIds((reminder?.assignments ?? []).filter((item) => item.assignment_type === "user" && item.user_id).map((item) => item.user_id as string));
    setRoleIds((reminder?.assignments ?? []).filter((item) => item.assignment_type === "role" && item.role_id).map((item) => item.role_id as string));
    setTerritoryIds((reminder?.assignments ?? []).filter((item) => item.assignment_type === "territory" && item.territory_id).map((item) => item.territory_id as string));
  }, [open, reminder]);

  const recipientCount = useMemo(() => (allCompanyUsers ? 1 : userIds.length + roleIds.length + territoryIds.length), [allCompanyUsers, userIds.length, roleIds.length, territoryIds.length]);

  if (!open) return null;

  const buildAssignments = (): ReminderAssignment[] => {
    if (allCompanyUsers) return [{ assignment_type: "all_company_users" }];
    return [
      ...userIds.map((userId) => ({ assignment_type: "user" as const, user_id: userId })),
      ...roleIds.map((roleId) => ({ assignment_type: "role" as const, role_id: roleId })),
      ...territoryIds.map((territoryId) => ({ assignment_type: "territory" as const, territory_id: territoryId })),
    ];
  };

  const submit = (status: ReminderStatus) => {
    onSave({
      title,
      description: description || null,
      category,
      priority,
      start_at: toIso(startAt) ?? null,
      due_at: toIso(dueAt) ?? new Date().toISOString(),
      timezone,
      recurrence_rule: recurrenceRule || null,
      recurrence_end_at: toIso(recurrenceEndAt) ?? null,
      status,
      requires_acknowledgement: requiresAcknowledgement,
      action_url: actionUrl || null,
      delivery_channels: deliveryChannels,
      assignments: buildAssignments(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-sm">
      <aside className="ml-auto h-full w-full max-w-3xl overflow-y-auto bg-white shadow-soft">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 p-5 backdrop-blur">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><CalendarClock size={14} /> Reminder workflow</div>
            <h2 className="mt-2 text-xl font-black text-brand-900">{reminder ? "Edit reminder" : "Add reminder"}</h2>
            <p className="muted-copy">Create a reminder, choose the audience, and control how it will be delivered.</p>
          </div>
          <Button variant="ghost" onClick={onClose}><X size={18} /></Button>
        </div>

        <form className="space-y-5 p-5" onSubmit={(event) => event.preventDefault()}>
          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <h3 className="mb-3 font-black text-brand-900">Reminder details</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="md:col-span-2"><label>Title</label><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Team plan submission" required /></div>
              <div className="md:col-span-2"><label>Description</label><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Add context for the assigned team." className="min-h-28 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none ring-0 transition focus:border-brand-300 focus:shadow-[0_0_0_3px_rgba(61,160,129,0.15)]" /></div>
              <div><label>Category</label><select value={category} onChange={(event) => setCategory(event.target.value as ReminderCategory)}>{categoryOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
              <div><label>Priority</label><select value={priority} onChange={(event) => setPriority(event.target.value as ReminderPriority)}>{priorityOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <h3 className="mb-3 font-black text-brand-900">Schedule</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div><label>Start date/time</label><input type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} /></div>
              <div><label>Due date/time</label><input type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} required /></div>
              <div><label>Timezone</label><input value={timezone} onChange={(event) => setTimezone(event.target.value)} /></div>
              <div><label>Repeat</label><select value={recurrenceRule} onChange={(event) => setRecurrenceRule(event.target.value)}>{repeatOptions.map((item) => <option key={item.label} value={item.value}>{item.label}</option>)}</select></div>
              <div><label>Recurrence end</label><input type="datetime-local" value={recurrenceEndAt} onChange={(event) => setRecurrenceEndAt(event.target.value)} /></div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-black text-brand-900">Assign to</h3>
                <p className="mt-1 text-sm text-slate-500">Choose who should receive this reminder inside the current company.</p>
              </div>
              <div className="rounded-full bg-white px-3 py-1 text-xs font-black text-brand-700 shadow-sm">{recipientCount} audience group{recipientCount === 1 ? "" : "s"}</div>
            </div>
            <label className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={allCompanyUsers} onChange={(event) => setAllCompanyUsers(event.target.checked)} className="size-4" /> Everyone in company</label>
            {!allCompanyUsers && (
              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <h4 className="text-sm font-black text-brand-900">Specific users</h4>
                  <div className="mt-3 max-h-52 space-y-2 overflow-y-auto pr-1">
                    {users.map((item) => <label key={item.id} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={userIds.includes(item.id)} onChange={() => setUserIds((current) => toggleId(current, item.id))} className="size-4" /> <span>{item.name}</span></label>)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <h4 className="text-sm font-black text-brand-900">Roles</h4>
                  <div className="mt-3 max-h-52 space-y-2 overflow-y-auto pr-1">
                    {roles.map((item) => <label key={item.id} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={roleIds.includes(item.id)} onChange={() => setRoleIds((current) => toggleId(current, item.id))} className="size-4" /> <span>{item.name}</span></label>)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <h4 className="text-sm font-black text-brand-900">Territories</h4>
                  <div className="mt-3 max-h-52 space-y-2 overflow-y-auto pr-1">
                    {territories.map((item) => <label key={item.id} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={territoryIds.includes(item.id)} onChange={() => setTerritoryIds((current) => toggleId(current, item.id))} className="size-4" /> <span>{String(item.area ?? item.name)}</span></label>)}
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <h3 className="mb-3 font-black text-brand-900">Delivery</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-sm font-black text-brand-900">Channels</p>
                <div className="mt-3 space-y-2">
                  {[
                    { value: "in_app", label: "In-app" },
                    { value: "email", label: "Email" },
                    { value: "push", label: "Push" },
                  ].map((item) => <label key={item.value} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={deliveryChannels.includes(item.value)} onChange={() => setDeliveryChannels((current) => current.includes(item.value) ? current.filter((channel) => channel !== item.value) : [...current, item.value])} className="size-4" /> {item.label}</label>)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-sm font-black text-brand-900">Reminder behavior</p>
                <label className="mt-3 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={requiresAcknowledgement} onChange={(event) => setRequiresAcknowledgement(event.target.checked)} className="size-4" /> Requires acknowledgement</label>
                <div className="mt-3"><label>Action URL</label><input value={actionUrl} onChange={(event) => setActionUrl(event.target.value)} placeholder="/survey or /admin/survey-entries" /></div>
              </div>
            </div>
          </section>

          <div className="sticky bottom-0 -mx-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-white/95 p-4 backdrop-blur">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="button" variant="secondary" onClick={() => submit("draft")}>Save Draft</Button>
            <Button type="button" onClick={() => submit("scheduled")} disabled={!title.trim() || !dueAt || !deliveryChannels.length || (!allCompanyUsers && !userIds.length && !roleIds.length && !territoryIds.length)}>Schedule Reminder</Button>
          </div>
        </form>
      </aside>
    </div>
  );
}
