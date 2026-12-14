"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, History, Loader2, PlayCircle, Printer, Send, ShoppingCart, XCircle } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { AutosaveIndicator } from "@/components/retailer-visits/AutosaveIndicator";
import { CancelVisitDialog } from "@/components/retailer-visits/CancelVisitDialog";
import { GpsActionPanel } from "@/components/retailer-visits/GpsActionPanel";
import { SectionCard } from "@/components/retailer-visits/SectionCard";
import { StatusBadge } from "@/components/retailer-visits/StatusBadge";
import { OrderStatusBadge } from "@/components/orders/OrderStatusBadge";
import { SubmitVisitDialog } from "@/components/retailer-visits/SubmitVisitDialog";
import { SubmittedVisitReport } from "@/components/retailer-visits/SubmittedVisitReport";
import { VisitAuditDrawer } from "@/components/retailer-visits/VisitAuditDrawer";
import { useVisitAutosave } from "@/components/retailer-visits/useVisitAutosave";
import { AttachmentsSection } from "@/components/retailer-visits/sections/AttachmentsSection";
import { CompetitorObservationSection } from "@/components/retailer-visits/sections/CompetitorObservationSection";
import { DoctorReferenceSection } from "@/components/retailer-visits/sections/DoctorReferenceSection";
import { PrescriptionObservationSection } from "@/components/retailer-visits/sections/PrescriptionObservationSection";
import { ProductObservationSection } from "@/components/retailer-visits/sections/ProductObservationSection";
import { VisitContextSection } from "@/components/retailer-visits/sections/VisitContextSection";
import { VisitOutcomeSection } from "@/components/retailer-visits/sections/VisitOutcomeSection";
import { cancelVisit, fetchRetailerVisit, startVisit, submitVisit } from "@/lib/retailerVisitApi";
import { fetchDefaultVisitTemplate } from "@/lib/visitTemplateApi";
import { useBeat, useRetailer, useTerritory, useUserById } from "@/lib/visitMasterOptions";
import { computeReadOnly, computeSectionStatus, computeSubmissionRequirements, orderedSections, roleCanSeeAction, shouldAutoStart, type SectionStatus } from "@/lib/visitTemplateConfig";
import { useAuthStore } from "@/stores/authStore";
import type { RetailerVisitDetail } from "@/types/retailerVisit";

const ADMIN_ROLES = new Set(["admin", "super_admin"]);

const SECTION_STATUS_STYLES: Record<SectionStatus, { label: string; dot: string; text: string }> = {
  complete: { label: "Complete", dot: "bg-emerald-500", text: "text-emerald-700" },
  required: { label: "Required", dot: "bg-rose-500", text: "text-rose-700" },
  in_progress: { label: "In progress", dot: "bg-amber-500", text: "text-amber-700" },
  not_started: { label: "Not started", dot: "bg-slate-300", text: "text-slate-500" },
};

function ConfigurationErrorState() {
  return (
    <AppShell>
      <Card className="mx-auto max-w-lg p-8 text-center">
        <h2 className="text-lg font-black text-brand-900">No active Visit Template configured</h2>
        <p className="mt-2 text-sm text-slate-500">
          An administrator needs to configure and activate a default Visit Template before Retailer Visits can be created or opened. Please contact your administrator.
        </p>
        <Link href="/retailer-visits" className="mt-4 inline-block">
          <Button variant="secondary">
            <ArrowLeft size={16} /> Back to Retailer Visits
          </Button>
        </Link>
      </Card>
    </AppShell>
  );
}

export function VisitWorkspace({ visitId }: { visitId: string }) {
  const qc = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const [auditOpen, setAuditOpen] = useState(false);
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [submitResult, setSubmitResult] = useState<RetailerVisitDetail | null>(null);

  const visitQuery = useQuery({ queryKey: ["retailer-visit", visitId], queryFn: () => fetchRetailerVisit(visitId) });
  const templateQuery = useQuery({ queryKey: ["default-visit-template"], queryFn: fetchDefaultVisitTemplate });

  const visit = visitQuery.data;
  const template = templateQuery.data;

  const retailer = useRetailer(visit?.retailer_id);
  const territory = useTerritory(visit?.territory_id);
  const beat = useBeat(visit?.beat_id ?? undefined);
  const mrUser = useUserById(visit?.mr_user_id);

  const isOwner = Boolean(user && visit && user.id === visit.mr_user_id);
  const isAdmin = Boolean(user && ADMIN_ROLES.has(user.role));
  const statusLocksEdit = visit ? visit.status === "submitted" || visit.status === "cancelled" : true;
  const backendAllowsEdit = isAdmin || isOwner; // Managers default to read-only for other users' visits (Phase 5 scope item 11).
  const readOnly = computeReadOnly({ statusLocksEdit, backendAllowsEdit, roleAllowsEdit: roleCanSeeAction(template?.role_visibility, "edit", user?.role) });
  const canSubmit = !statusLocksEdit && backendAllowsEdit && roleCanSeeAction(template?.role_visibility, "submit", user?.role);
  const canCancel = !statusLocksEdit && backendAllowsEdit && Boolean(template?.allow_cancel) && roleCanSeeAction(template?.role_visibility, "cancel", user?.role);

  function handleVisitUpdated(updated: RetailerVisitDetail) {
    qc.setQueryData(["retailer-visit", visitId], updated);
  }

  const autosave = useVisitAutosave(visit ?? ({} as RetailerVisitDetail), readOnly || !visit, handleVisitUpdated);

  const startMutation = useMutation({
    mutationFn: () => startVisit(visitId),
    onSuccess: (updated) => {
      handleVisitUpdated(updated);
      toast({ title: "Visit started", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not start visit", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const submitMutation = useMutation({
    mutationFn: () => submitVisit(visitId),
    onSuccess: (updated) => {
      handleVisitUpdated(updated);
      setSubmitDialogOpen(false);
      setSubmitResult(updated);
      toast({ title: "Visit submitted", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not submit visit", description: error instanceof Error ? error.message : "Please resolve the issues and try again.", tone: "error" }),
  });

  const cancelMutation = useMutation({
    mutationFn: (reason: string) => cancelVisit(visitId, reason),
    onSuccess: (updated) => {
      handleVisitUpdated(updated);
      setCancelDialogOpen(false);
      toast({ title: "Visit cancelled", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not cancel visit", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  function handleCheckInSuccess(updated: RetailerVisitDetail) {
    handleVisitUpdated(updated);
    if (template && shouldAutoStart(template, updated.status)) {
      startMutation.mutate();
    }
  }

  const requirements = useMemo(() => (template && visit ? computeSubmissionRequirements(template, visit) : []), [template, visit]);

  if (visitQuery.isLoading || templateQuery.isLoading) {
    return (
      <AppShell>
        <div className="space-y-3">
          <div className="skeleton h-24 w-full rounded-2xl" />
          <div className="skeleton h-64 w-full rounded-2xl" />
        </div>
      </AppShell>
    );
  }

  if (visitQuery.isError || !visit) {
    return (
      <AppShell>
        <Card className="mx-auto max-w-lg p-8 text-center">
          <h2 className="text-lg font-black text-brand-900">Visit not found</h2>
          <p className="mt-2 text-sm text-slate-500">This visit does not exist, or you do not have permission to view it.</p>
          <Link href="/retailer-visits" className="mt-4 inline-block">
            <Button variant="secondary">
              <ArrowLeft size={16} /> Back to Retailer Visits
            </Button>
          </Link>
        </Card>
      </AppShell>
    );
  }

  if (!template) return <ConfigurationErrorState />;

  const sections = orderedSections(template);
  const sectionStatuses = sections
    .filter((section) => section.section_key !== "attachments")
    .map((section) => ({ section, status: computeSectionStatus(template, visit, section.section_key) }));
  const completedSectionCount = sectionStatuses.filter((item) => item.status === "complete").length;
  const overallCompletionPercent = sectionStatuses.length ? Math.round((completedSectionCount / sectionStatuses.length) * 100) : 100;
  const outstandingRequiredLabels = sectionStatuses.filter((item) => item.status === "required").map((item) => item.section.label);

  return (
    <AppShell>
      <div className="space-y-4 pb-24">
        <Card className="sticky top-16 z-10 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/retailer-visits" className="text-slate-400 hover:text-brand-700" aria-label="Back to Retailer Visits">
                  <ArrowLeft size={18} />
                </Link>
                <span className="font-black text-brand-900">{visit.visit_reference}</span>
                <StatusBadge status={visit.status} />
                {!readOnly && <AutosaveIndicator status={autosave.status} onRetry={autosave.retry} />}
              </div>
              <p className="mt-1 truncate text-sm text-slate-500">
                {retailer.data?.name ?? "Retailer"} · {territory.data?.name ?? territory.data?.area ?? "Territory"} · {mrUser.data?.name ?? "MR"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
                  const rows: string[] = [
                    ["Section", "Field / Item", "Details", "Extra / Values"].map(esc).join(","),
                    ["Visit Summary", "Visit Reference", visit.visit_reference, `Status: ${visit.status}`].map(esc).join(","),
                    ["Visit Summary", "Retailer", retailer.data?.name ?? "-", `Territory: ${territory.data?.name ?? territory.data?.area ?? "-"} | Beat: ${beat.data?.name ?? "-"}`].map(esc).join(","),
                    ["Visit Summary", "MR", mrUser.data?.name ?? "-", `Visit Date: ${visit.visit_date}`].map(esc).join(","),
                    ["Visit Summary", "Order Reference", visit.order_reference ?? "None", `Order Status: ${visit.order_status ?? "-"}`].map(esc).join(","),
                    ["Location", "Check-In", visit.check_in_at ?? "Not captured", visit.check_in_latitude != null ? `${visit.check_in_latitude}, ${visit.check_in_longitude}` : "-"].map(esc).join(","),
                    ["Location", "Check-Out", visit.check_out_at ?? "Not captured", visit.check_out_latitude != null ? `${visit.check_out_latitude}, ${visit.check_out_longitude}` : "-"].map(esc).join(","),
                  ];
                  const customObj = (visit.custom_values ?? {}) as Record<string, unknown>;
                  Object.entries(customObj).forEach(([k, val]) => {
                    rows.push(["Custom Field", k, String(val ?? "-"), ""].map(esc).join(","));
                  });
                  const prodNameById = new Map((template.active_products ?? []).map((ap) => [ap.product_id, ap.product_name ?? ap.product_id]));
                  (visit.products ?? []).forEach((p, idx) => {
                    rows.push([
                      "Product Observation",
                      prodNameById.get(p.product_id) ?? p.product_id ?? `Product ${idx + 1}`,
                      `Stock: ${p.stock_available ?? "-"} | Monthly Sale: ${p.monthly_sale_qty ?? "-"} | Purchase: ${p.purchase_qty ?? "-"} | Order Qty: ${p.retailer_order_qty ?? "-"}`,
                      `MRP: ${p.mrp ?? "-"} | PTR: ${p.ptr ?? "-"} | PTS: ${p.pts ?? "-"} | Scheme: ${p.scheme ?? "-"} | Remarks: ${p.observation ?? "-"}`,
                    ].map(esc).join(","));
                  });
                  (visit.competitors ?? []).forEach((c, idx) => {
                    rows.push([
                      "Competitor Observation",
                      c.brand_name ?? `Competitor ${idx + 1}`,
                      `Pack: ${c.pack ?? "-"} | Strength: ${c.strength ?? "-"} | Stock: ${c.stock_qty ?? "-"} | Monthly Sale: ${c.monthly_sale_qty ?? "-"}`,
                      `MRP: ${c.mrp ?? "-"} | Remarks: ${c.remarks ?? "-"}`,
                    ].map(esc).join(","));
                  });
                  (visit.doctor_references ?? []).forEach((d, idx) => {
                    rows.push([
                      "Doctor Reference",
                      d.doctor_id ?? `Doctor ${idx + 1}`,
                      `Relationship: ${d.relationship_type ?? "-"} | Feedback: ${d.retailer_feedback ?? "-"}`,
                      `Remarks: ${d.remarks ?? "-"}`,
                    ].map(esc).join(","));
                  });
                  (visit.prescriptions ?? []).forEach((rx, idx) => {
                    rows.push([
                      "Prescription Observation",
                      `Rx Entry ${idx + 1}`,
                      JSON.stringify(rx.custom_values ?? {}),
                      rx.remarks ?? "",
                    ].map(esc).join(","));
                  });
                  rows.push(["Visit Outcome", "Remarks", visit.remarks ?? "-", `Completed At: ${visit.completed_at ?? "-"}`].map(esc).join(","));
                  const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${visit.visit_reference}_rcpa_report.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                <Download size={15} /> Download CSV
              </Button>
              <Button type="button" variant="secondary" onClick={() => window.print()}>
                <Printer size={15} /> Print / PDF
              </Button>
              <Button type="button" variant="secondary" onClick={() => setAuditOpen(true)}>
                <History size={15} /> Audit
              </Button>
            </div>
          </div>

          {readOnly && (
            <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs font-semibold text-slate-500">
              {statusLocksEdit ? `This visit is ${visit.status} and is read-only.` : "You have read-only access to this visit."}
            </p>
          )}
        </Card>

        {visit.order_reference && (
          <Card className="flex flex-wrap items-center justify-between gap-3 border-emerald-100 bg-emerald-50/60 p-4">
            <div className="flex items-center gap-3">
              <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                <ShoppingCart size={17} />
              </div>
              <div>
                <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Order Collected</p>
                <p className="text-sm font-bold text-slate-800">{visit.order_reference}</p>
              </div>
            </div>
            {visit.order_status && <OrderStatusBadge status={visit.order_status} />}
          </Card>
        )}

        <Card className="p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-black uppercase tracking-wide text-slate-400">Visit progress</p>
            <span className="text-sm font-black text-brand-800">{overallCompletionPercent}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${overallCompletionPercent}%` }} />
          </div>
          {outstandingRequiredLabels.length > 0 && (
            <p className="mt-2 text-xs font-semibold text-rose-700">Still required before submission: {outstandingRequiredLabels.join(", ")}</p>
          )}
        </Card>

        {/* Compact horizontal progress strip below lg; a vertical connected stepper from lg up --
            both render the same anchor links / status vocabulary the section-status tests assert on. */}
        <nav className="flex gap-2 overflow-x-auto pb-1 lg:hidden" aria-label="Visit sections">
          {sections.map((section) => {
            const status = computeSectionStatus(template, visit, section.section_key);
            const style = SECTION_STATUS_STYLES[status];
            return (
              <a
                key={section.id}
                href={`#visit-section-${section.section_key}`}
                className="flex min-w-max items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-600 shadow-sm hover:text-brand-700 dark:bg-surface dark:text-ink-secondary dark:hover:text-brand-300"
                title={`${section.label}: ${style.label}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
                {section.label}
                <span className={`text-[10px] font-black uppercase tracking-wide ${style.text}`}>{style.label}</span>
              </a>
            );
          })}
        </nav>
        {/* Distinct accessible name from the mobile <nav> above -- both are always in the DOM
            (Tailwind's lg:hidden/hidden lg:block only affects CSS visibility, not the a11y
            tree), so two landmarks sharing one name would both be ambiguous for screen-reader
            landmark navigation and for `getByRole("navigation", { name: /visit sections/i })`. */}
        <div className="lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-5">
        <nav className="hidden lg:block lg:sticky lg:top-28" aria-label="Visit section stepper">
          <Card className="p-3">
            <ol className="relative space-y-0.5">
              {sections.map((section, index) => {
                const status = computeSectionStatus(template, visit, section.section_key);
                const style = SECTION_STATUS_STYLES[status];
                const isLast = index === sections.length - 1;
                return (
                  <li key={section.id} className="relative">
                    <a
                      href={`#visit-section-${section.section_key}`}
                      className="group flex items-start gap-3 rounded-xl px-2 py-2.5 text-sm hover:bg-slate-50 dark:hover:bg-surface-muted"
                      title={`${section.label}: ${style.label}`}
                    >
                      <span className="relative flex shrink-0 flex-col items-center">
                        <span className={`z-10 grid size-5 place-items-center rounded-full ${status === "complete" ? "bg-emerald-500" : status === "required" ? "bg-rose-500" : status === "in_progress" ? "bg-amber-500" : "bg-slate-200 dark:bg-surface-muted"}`} aria-hidden="true">
                          <span className="size-1.5 rounded-full bg-white" />
                        </span>
                        {!isLast && <span className="mt-0.5 h-full min-h-[18px] w-px flex-1 bg-slate-200 dark:bg-line" aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1 pt-0.5">
                        <span className="block truncate font-bold text-slate-700 group-hover:text-brand-700 dark:text-ink-secondary dark:group-hover:text-brand-300">{section.label}</span>
                        <span className={`text-[10px] font-black uppercase tracking-wide ${style.text}`}>{style.label}</span>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ol>
          </Card>
        </nav>

        <div className="min-w-0 space-y-4">
        {readOnly ? (
          <SubmittedVisitReport
            visit={visit}
            template={template}
            retailerName={retailer.data?.name ?? "Retailer"}
            territoryName={territory.data?.name ?? territory.data?.area ?? "Territory"}
            beatName={beat.data?.name ?? "-"}
            mrName={mrUser.data?.name ?? "MR"}
            isAdminOrManager={isAdmin || user?.role === "manager"}
          />
        ) : (
        <>
        <Card className="space-y-4 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-slate-400">Location</p>
          <GpsActionPanel mode="check-in" visit={visit} template={template} readOnly={readOnly} onSuccess={handleCheckInSuccess} />
          {visit.check_in_at && <GpsActionPanel mode="check-out" visit={visit} template={template} readOnly={readOnly} onSuccess={handleVisitUpdated} />}
          {visit.status === "checked_in" && !template.auto_start_after_checkin && !readOnly && (
            <Button type="button" onClick={() => startMutation.mutate()} disabled={startMutation.isPending}>
              {startMutation.isPending ? <Loader2 className="animate-spin" size={16} /> : <PlayCircle size={16} />} Start Visit
            </Button>
          )}
        </Card>

        {sections.map((section) => {
          switch (section.section_key) {
            case "visit_context":
              return (
                <SectionCard key={section.id} section={section}>
                  <VisitContextSection
                    visit={visit}
                    section={section}
                    retailerName={retailer.data?.name ?? "Retailer"}
                    territoryName={territory.data?.name ?? territory.data?.area ?? "Territory"}
                    beatName={beat.data?.name ?? null}
                    mrName={mrUser.data?.name ?? "MR"}
                    readOnly={readOnly}
                    draft={autosave.draft}
                    setField={autosave.setField}
                    setCustomValue={autosave.setCustomValue}
                  />
                </SectionCard>
              );
            case "product_observation":
              return (
                <SectionCard key={section.id} section={section}>
                  <ProductObservationSection visit={visit} section={section} activeProducts={template.active_products} readOnly={readOnly} />
                </SectionCard>
              );
            case "competitor_observation":
              return (
                <SectionCard key={section.id} section={section}>
                  <CompetitorObservationSection visit={visit} section={section} readOnly={readOnly} />
                </SectionCard>
              );
            case "doctor_references":
              return (
                <SectionCard key={section.id} section={section}>
                  <DoctorReferenceSection visit={visit} section={section} readOnly={readOnly} />
                </SectionCard>
              );
            case "prescription_observation":
              return (
                <SectionCard key={section.id} section={section}>
                  <PrescriptionObservationSection visit={visit} section={section} readOnly={readOnly} />
                </SectionCard>
              );
            case "visit_outcome":
              return (
                <SectionCard key={section.id} section={section}>
                  <VisitOutcomeSection section={section} readOnly={readOnly} draft={autosave.draft} setField={autosave.setField} setCustomValue={autosave.setCustomValue} />
                </SectionCard>
              );
            case "attachments":
              return template.attachments_enabled ? (
                <SectionCard key={section.id} section={section}>
                  <AttachmentsSection template={template} />
                </SectionCard>
              ) : null;
            default:
              return null;
          }
        })}
        </>
        )}
        </div>
        </div>
      </div>

      {(canSubmit || canCancel) && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:pl-72">
          <div className="mx-auto flex max-w-5xl flex-wrap justify-end gap-2">
            {canCancel && (
              <Button type="button" variant="secondary" onClick={() => setCancelDialogOpen(true)}>
                <XCircle size={16} /> Cancel Visit
              </Button>
            )}
            {canSubmit && (
              <Button type="button" onClick={() => setSubmitDialogOpen(true)}>
                <Send size={16} /> Submit Visit
              </Button>
            )}
          </div>
        </div>
      )}

      <SubmitVisitDialog open={submitDialogOpen} requirements={requirements} submitting={submitMutation.isPending} onCancel={() => setSubmitDialogOpen(false)} onConfirm={() => submitMutation.mutate()} />
      <CancelVisitDialog open={cancelDialogOpen} submitting={cancelMutation.isPending} onCancel={() => setCancelDialogOpen(false)} onConfirm={(reason) => cancelMutation.mutate(reason)} />
      <VisitAuditDrawer visitId={visitId} open={auditOpen} onClose={() => setAuditOpen(false)} />

      {submitResult && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-slate-950/35 px-4 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 text-center">
            <div className={`mx-auto grid size-12 place-items-center rounded-full ${submitResult.order_reference ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
              {submitResult.order_reference ? <ShoppingCart size={22} /> : <Send size={22} />}
            </div>
            <h2 className="mt-4 text-lg font-black text-brand-900">
              {submitResult.order_reference ? "Order Created Successfully" : "Visit Submitted"}
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              {submitResult.order_reference
                ? `Order ${submitResult.order_reference} was created from this visit's product lines.`
                : "This visit was submitted without an order -- no product line had a retailer order quantity greater than zero."}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Button type="button" variant="secondary" onClick={() => setSubmitResult(null)}>
                Return to Visit
              </Button>
              {submitResult.order_reference && submitResult.order_id && (
                <Link href={`/orders/${submitResult.order_id}`}>
                  <Button type="button">View Order</Button>
                </Link>
              )}
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
