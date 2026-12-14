"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { AlertTriangle } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { MrFieldActionsPanel } from "@/components/retailer-visits/MrFieldActionsPanel";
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

export function CreateVisitForm({ defaultRetailerId }: { defaultRetailerId?: string }) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const canPickMr = Boolean(user && ADMIN_ROLES.has(user.role));

  const territories = useTerritories();
  const beats = useBeats();
  const retailers = useRetailers();
  const employees = useEmployees();

  const form = useForm<z.infer<typeof retailerVisitCreateSchema>>({
    resolver: zodResolver(retailerVisitCreateSchema),
    // defaultRetailerId comes from the Nearby page's Start Visit deep link
    // (/retailer-visits/new?retailer_id=...) -- preselects the retailer only; territory/beat
    // still resolve from it via the effect below, and nothing is created until the user
    // submits this form.
    defaultValues: { visit_date: today(), territory_id: "", beat_id: "", retailer_id: defaultRetailerId ?? "", mr_user_id: "", visit_purpose: "", contact_person: "", remarks: "" },
  });

  const retailerId = form.watch("retailer_id");

  const selectedRetailer = useMemo(() => (retailers.data ?? []).find((retailer) => retailer.id === retailerId), [retailers.data, retailerId]);
  const retailerTerritory = useMemo(
    () => (territories.data ?? []).find((territory) => territory.id === (selectedRetailer?.territory_id as string | undefined)),
    [territories.data, selectedRetailer]
  );
  const retailerBeat = useMemo(
    () => (beats.data ?? []).find((beat) => beat.id === (selectedRetailer?.beat_id as string | undefined)),
    [beats.data, selectedRetailer]
  );
  const retailerMissingTerritory = Boolean(selectedRetailer) && !selectedRetailer?.territory_id;
  const retailerMissingBeat = Boolean(selectedRetailer) && !selectedRetailer?.beat_id;

  // Territory and Beat are derived from the selected Retailer, not chosen independently --
  // keeps them from ever drifting apart from the retailer's own master-data assignment.
  useEffect(() => {
    form.setValue("territory_id", (selectedRetailer?.territory_id as string | undefined) ?? "");
    form.setValue("beat_id", (selectedRetailer?.beat_id as string | undefined) ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRetailer]);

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
    <div className="space-y-4">
      <MrFieldActionsPanel />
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

          <label className="block text-sm sm:col-span-2" htmlFor="retailer_id">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Retailer</span>
            <select id="retailer_id" {...form.register("retailer_id")}>
              <option value="">Select retailer...</option>
              {(retailers.data ?? []).map((retailer) => (
                <option key={retailer.id} value={retailer.id}>
                  {retailer.name}
                </option>
              ))}
            </select>
            {form.formState.errors.retailer_id && <p className="mt-1 text-xs text-rose-600">{form.formState.errors.retailer_id.message}</p>}
            <p className="mt-1 text-xs text-slate-400">
              Territory and Beat are filled in automatically from the retailer's own master data.{" "}
              <Link href="/master-requests" className="font-bold text-brand-700 underline">
                Don't see a retailer?
              </Link>
            </p>
          </label>

          {selectedRetailer && (
            <>
              <div className="block text-sm">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Territory</span>
                <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-700">
                  {retailerTerritory?.name ?? retailerTerritory?.area ?? "Not assigned"}
                </p>
                {retailerMissingTerritory && (
                  <p className="mt-1 flex items-start gap-1.5 text-xs font-semibold text-rose-600">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                    This retailer has no Territory assigned, so a visit cannot be created yet.{" "}
                    <Link href="/master-requests" className="underline">
                      Request a correction
                    </Link>
                    .
                  </p>
                )}
              </div>
              <div className="block text-sm">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Beat</span>
                <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-700">{retailerBeat?.name ?? "Not assigned"}</p>
                {retailerMissingBeat && (
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-600">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                    This retailer has no Beat assigned.{" "}
                    <Link href="/master-requests" className="underline">
                      Request a correction
                    </Link>
                    .
                  </p>
                )}
              </div>
            </>
          )}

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
          <Button type="submit" disabled={createMutation.isPending || retailerMissingTerritory}>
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
    </div>
  );
}
