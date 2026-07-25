"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { createRetailerVisit } from "@/lib/retailerVisitApi";
import { retailerVisitCreateSchema } from "@/lib/validators";
import { useBeats, useEmployees, useRetailers, useTerritories } from "@/lib/visitMasterOptions";
import { useAuthStore } from "@/stores/authStore";

const ADMIN_ROLES = new Set(["admin", "super_admin", "manager"]);

const WORKFLOW_PREVIEW = [
  "Visit Context",
  "GPS Check-In",
  "Products",
  "Competitors",
  "Doctors",
  "Prescriptions",
  "Outcome",
  "Check-Out and Submit",
];

function today() {
  return new Date().toLocaleDateString("en-CA");
}

export function CreateVisitForm() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const canPickMr = Boolean(user && ADMIN_ROLES.has(user.role));

  const territories = useTerritories();
  const beats = useBeats();
  const retailers = useRetailers();
  const employees = useEmployees();

  const form = useForm<z.infer<typeof retailerVisitCreateSchema>>({
    resolver: zodResolver(retailerVisitCreateSchema),
    defaultValues: { visit_date: today(), territory_id: "", beat_id: "", retailer_id: "", mr_user_id: "", visit_purpose: "", contact_person: "", remarks: "" },
  });

  const territoryId = form.watch("territory_id");
  const beatId = form.watch("beat_id");

  const filteredBeats = useMemo(() => (beats.data ?? []).filter((beat) => !territoryId || beat.territory_id === territoryId), [beats.data, territoryId]);
  const filteredRetailers = useMemo(
    () => (retailers.data ?? []).filter((retailer) => (!territoryId || retailer.territory_id === territoryId) && (!beatId || retailer.beat_id === beatId)),
    [retailers.data, territoryId, beatId]
  );

  const createMutation = useMutation({
    mutationFn: createRetailerVisit,
    onSuccess: (visit) => {
      toast({ title: "Draft visit created", description: `Reference ${visit.visit_reference}`, tone: "success" });
      router.push(`/retailer-visits/${visit.id}`);
    },
    onError: (error) => toast({ title: "Could not create visit", description: error instanceof Error ? error.message : "Please check the details and try again.", tone: "error" }),
  });

  function onSubmit(values: z.infer<typeof retailerVisitCreateSchema>) {
    createMutation.mutate({
      visit_date: values.visit_date,
      territory_id: values.territory_id,
      beat_id: values.beat_id || undefined,
      retailer_id: values.retailer_id,
      mr_user_id: canPickMr && values.mr_user_id ? values.mr_user_id : undefined,
      visit_purpose: values.visit_purpose || undefined,
      contact_person: values.contact_person || undefined,
      remarks: values.remarks || undefined,
    });
  }

  return (
    <Card className="mx-auto max-w-2xl p-5">
      <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm" htmlFor="visit_date">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Visit Date</span>
            <input id="visit_date" type="date" {...form.register("visit_date")} />
            {form.formState.errors.visit_date && <p className="mt-1 text-xs text-rose-600">{form.formState.errors.visit_date.message}</p>}
          </label>

          {canPickMr && (
            <label className="block text-sm" htmlFor="mr_user_id">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">MR User</span>
              <select id="mr_user_id" {...form.register("mr_user_id")}>
                <option value="">Myself ({user?.name})</option>
                {employees.data?.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block text-sm" htmlFor="territory_id">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Territory</span>
            <select
              id="territory_id"
              {...form.register("territory_id", {
                onChange: () => {
                  form.setValue("beat_id", "");
                  form.setValue("retailer_id", "");
                },
              })}
            >
              <option value="">Select territory...</option>
              {territories.data?.map((territory) => (
                <option key={territory.id} value={territory.id}>
                  {territory.name}
                </option>
              ))}
            </select>
            {form.formState.errors.territory_id && <p className="mt-1 text-xs text-rose-600">{form.formState.errors.territory_id.message}</p>}
          </label>

          <label className="block text-sm" htmlFor="beat_id">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Beat</span>
            <select id="beat_id" {...form.register("beat_id", { onChange: () => form.setValue("retailer_id", "") })} disabled={!territoryId}>
              <option value="">{territoryId ? "All beats" : "Select a territory first"}</option>
              {filteredBeats.map((beat) => (
                <option key={beat.id} value={beat.id}>
                  {beat.name}
                </option>
              ))}
            </select>
            {territoryId && !filteredBeats.length && (
              <p className="mt-1 text-xs text-slate-400">
                No Beats configured for this Territory. Beat is optional, so you can continue without one, or{" "}
                <Link href="/master-requests" className="font-bold text-brand-700 underline">
                  request a new Beat
                </Link>
                .
              </p>
            )}
          </label>

          <label className="block text-sm sm:col-span-2" htmlFor="retailer_id">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Retailer</span>
            <select id="retailer_id" {...form.register("retailer_id")} disabled={!territoryId}>
              <option value="">{territoryId ? "Select retailer..." : "Select a territory first"}</option>
              {filteredRetailers.map((retailer) => (
                <option key={retailer.id} value={retailer.id}>
                  {retailer.name}
                </option>
              ))}
            </select>
            {form.formState.errors.retailer_id && <p className="mt-1 text-xs text-rose-600">{form.formState.errors.retailer_id.message}</p>}
            {territoryId && !filteredRetailers.length && (
              <p className="mt-1 text-xs text-slate-400">
                No retailers found for this territory/beat. Ask an administrator to configure retailers, or{" "}
                <Link href="/master-requests" className="font-bold text-brand-700 underline">
                  request a new Retailer
                </Link>
                .
              </p>
            )}
          </label>

          <label className="block text-sm" htmlFor="visit_purpose">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Visit Purpose</span>
            <input id="visit_purpose" {...form.register("visit_purpose")} placeholder="Routine call, order follow-up, ..." />
          </label>

          <label className="block text-sm" htmlFor="contact_person">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Contact Person</span>
            <input id="contact_person" {...form.register("contact_person")} placeholder="Who you expect to meet" />
          </label>

          <label className="block text-sm sm:col-span-2" htmlFor="remarks">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Remarks</span>
            <textarea id="remarks" className="min-h-20 w-full" {...form.register("remarks")} />
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="submit" disabled={createMutation.isPending}>
            {createMutation.isPending ? "Creating..." : "Create Visit & Continue"}
          </Button>
        </div>
      </form>

      <div className="mt-6 border-t border-slate-100 pt-4">
        <p className="text-xs font-black uppercase tracking-wide text-slate-400">What happens next</p>
        <ol className="mt-2 grid gap-x-6 gap-y-1 text-sm text-slate-600 sm:grid-cols-2">
          {WORKFLOW_PREVIEW.map((step, index) => (
            <li key={step} className="flex items-center gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-black text-brand-700">{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}
