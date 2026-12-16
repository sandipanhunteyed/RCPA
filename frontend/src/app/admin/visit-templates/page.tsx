"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Copy, MoreHorizontal, Plus, Search, Star, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageHelp } from "@/components/shared/PageHelp";
import { Stepper, type StepperStep } from "@/components/shared/Stepper";
import { GeneralTab } from "@/components/visit-templates/GeneralTab";
import { SectionsTab } from "@/components/visit-templates/SectionsTab";
import { ActiveProductsTab } from "@/components/visit-templates/ActiveProductsTab";
import { RecommendedFieldsChecklist } from "@/components/visit-templates/RecommendedFieldsChecklist";
import { SectionFieldsManager } from "@/components/visit-templates/SectionFieldsManager";
import { RulesStep } from "@/components/visit-templates/RulesStep";
import { LivePreviewTab } from "@/components/visit-templates/LivePreviewTab";
import { activateVisitTemplate, cloneVisitTemplate, createVisitTemplate, deleteVisitTemplate, fetchVisitTemplateDetail, listVisitTemplates, type VisitTemplateListItem } from "@/lib/visitTemplateApi";
import { api } from "@/lib/api";

type StatusFilter = "all" | "default" | "active" | "inactive";

function templateStatus(template: VisitTemplateListItem): "default" | "active" | "inactive" {
  if (template.is_default && template.is_active) return "default";
  if (template.is_active) return "active";
  return "inactive";
}

function formatUpdatedAt(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(parsed);
}

const STEPS: StepperStep[] = [
  { key: "details", label: "Template Details" },
  { key: "sections", label: "Visit Sections" },
  { key: "products", label: "Products" },
  { key: "competitors", label: "Competitors" },
  { key: "doctors", label: "Doctors" },
  { key: "prescription", label: "Prescriptions" },
  { key: "outcome", label: "Outcome" },
  { key: "rules", label: "Rules" },
  { key: "preview", label: "Preview and Publish" },
];

export default function VisitTemplatesAdminPage() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [visited, setVisited] = useState<Set<string>>(new Set(["details"]));
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VisitTemplateListItem | null>(null);

  const templates = useQuery({ queryKey: ["admin-visit-templates"], queryFn: listVisitTemplates });

  const filteredTemplates = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (templates.data ?? []).filter((template) => {
      if (term && !template.name.toLowerCase().includes(term)) return false;
      if (statusFilter !== "all" && templateStatus(template) !== statusFilter) return false;
      return true;
    });
  }, [templates.data, search, statusFilter]);

  const invalidateTemplates = () => {
    qc.invalidateQueries({ queryKey: ["admin-visit-templates"] });
    qc.invalidateQueries({ queryKey: ["default-visit-template"] });
  };

  const setDefault = useMutation({
    mutationFn: (id: string) => activateVisitTemplate(id),
    onSuccess: () => {
      invalidateTemplates();
      toast({ title: "Default template updated", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not set as default", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const duplicate = useMutation({
    mutationFn: (template: VisitTemplateListItem) => cloneVisitTemplate(template.id, `${template.name} (Copy)`),
    onSuccess: (cloned) => {
      invalidateTemplates();
      setSelectedId(cloned.id);
      toast({ title: "Template duplicated", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not duplicate the template", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteVisitTemplate(id),
    onSuccess: (_, id) => {
      invalidateTemplates();
      setDeleteTarget(null);
      if (selectedId === id) setSelectedId(null);
      toast({ title: "Template deleted", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not delete the template", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const defaultTemplate = templates.data?.find((item) => item.is_default && item.is_active);
  const activeId = selectedId ?? defaultTemplate?.id ?? templates.data?.[0]?.id ?? null;

  const detail = useQuery({
    queryKey: ["admin-visit-template-detail", activeId],
    queryFn: () => fetchVisitTemplateDetail(activeId!),
    enabled: Boolean(activeId),
  });

  const createDefault = useMutation({
    mutationFn: async () => {
      const created = await createVisitTemplate("Default Visit Template");
      return activateVisitTemplate(created.id);
    },
    onSuccess: (template) => {
      qc.invalidateQueries({ queryKey: ["admin-visit-templates"] });
      qc.invalidateQueries({ queryKey: ["default-visit-template"] });
      setSelectedId(template.id);
      toast({ title: "Default Visit Template created", description: "Standard sections were added automatically. Assign active products next.", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not create the template", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  useEffect(() => {
    setStepIndex(0);
    setVisited(new Set(["details"]));
  }, [activeId]);

  function goTo(index: number) {
    setStepIndex(index);
    setVisited((current) => new Set([...current, STEPS[index].key]));
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <PageHeader
          title="Visit Templates"
          description="Configure the Retailer Visit form in the same order field staff perform a visit -- from the basics through to what they see on submission."
          meta={<p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Configuration</p>}
        />

        <PageHelp
          purpose="Configures the complete Retailer Visit form and its behavior -- which sections and fields field staff see, GPS strictness, what's required before submission, who can do what, and which notifications fire."
          workflow={[
            "Pick or create the template on the left",
            "Walk the steps in order: Details, Sections, Products, Competitors, Doctors, Prescriptions, Outcome, Rules",
            "Finish on Preview and Publish to check it looks right on Desktop and Mobile before field staff see it",
          ]}
          nextStep="Changes save per step and take effect immediately for new and in-progress visits."
        />

        {templates.isLoading ? (
          <Card className="p-6 text-sm text-slate-500">Loading templates...</Card>
        ) : !templates.data?.length ? (
          <Card className="p-6 text-center">
            <h3 className="text-lg font-black text-brand-900">No Visit Template exists yet</h3>
            <p className="mt-2 text-sm text-slate-500">Create the default template to unlock Retailer Visit creation for field users.</p>
            <Button type="button" className="mt-4" disabled={createDefault.isPending} onClick={() => createDefault.mutate()}>
              <Plus size={15} /> {createDefault.isPending ? "Creating..." : "Create Default Visit Template"}
            </Button>
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
            <Card className="p-0">
              <div className="space-y-2 border-b border-slate-100 p-3 dark:border-line">
                <label className="relative block normal-case tracking-normal">
                  <Search className="absolute left-3 top-2.5 text-slate-400" size={15} />
                  <input className="pl-8 text-sm" placeholder="Search templates..." value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search templates" />
                </label>
                <select className="text-sm" aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}>
                  <option value="all">All statuses</option>
                  <option value="default">Default</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto dark:divide-line">
                {!filteredTemplates.length ? (
                  <p className="p-4 text-sm text-slate-500">No templates match this search or filter.</p>
                ) : (
                  filteredTemplates.map((template) => {
                    const status = templateStatus(template);
                    return (
                      <div key={template.id} className={`flex items-center gap-1 p-3 ${activeId === template.id ? "bg-brand-50/60 dark:bg-brand-950/30" : ""}`}>
                        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setSelectedId(template.id)}>
                          <span className="flex items-center gap-1.5">
                            <span className="truncate font-bold text-slate-800 dark:text-ink-primary">{template.name}</span>
                            <Badge tone="slate">{(template as unknown as { visit_type?: string }).visit_type ?? "retailer"}</Badge>
                            {status === "default" && <Badge tone="green">Default</Badge>}
                            {status === "active" && <Badge tone="blue">Active</Badge>}
                            {status === "inactive" && <Badge tone="slate">Inactive</Badge>}
                          </span>
                          <span className="mt-0.5 block text-xs text-slate-400">Updated {formatUpdatedAt(template.updated_at)}</span>
                        </button>
                        <div className="relative shrink-0">
                          <Button variant="ghost" className="h-8 px-2" aria-label={`More actions for ${template.name}`} onClick={() => setOpenMenuId((current) => (current === template.id ? null : template.id))}>
                            <MoreHorizontal size={15} />
                          </Button>
                          {openMenuId === template.id && (
                            <div className="absolute right-0 z-20 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-elevated dark:border-line dark:bg-surface-elevated">
                              <button type="button" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:text-ink-secondary dark:hover:bg-surface-muted" onClick={() => { setOpenMenuId(null); duplicate.mutate(template); }}>
                                <Copy size={14} /> Duplicate
                              </button>
                              {status !== "default" && (
                                <button type="button" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:text-ink-secondary dark:hover:bg-surface-muted" onClick={() => { setOpenMenuId(null); setDefault.mutate(template.id); }}>
                                  <Star size={14} /> Set as Default
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={status === "default"}
                                title={status === "default" ? "The default template can't be deleted -- set another template as default first." : undefined}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-rose-300 dark:hover:bg-rose-950/40"
                                onClick={() => { setOpenMenuId(null); setDeleteTarget(template); }}
                              >
                                <Trash2 size={14} /> Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="p-3">
                <Button type="button" variant="secondary" className="w-full" disabled={createDefault.isPending} onClick={() => createDefault.mutate()}>
                  <Plus size={14} /> New Template
                </Button>
              </div>
            </Card>

            <div className="space-y-4">
              {detail.isLoading || !detail.data ? (
                <Card className="p-5 text-sm text-slate-500">Select a template to manage it.</Card>
              ) : (
                <>
                  <Card className="sticky top-[76px] z-10 p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-600">Visit Type:</span>
                        <select
                          value={(detail.data as unknown as { visit_type?: string }).visit_type ?? "retailer"}
                          onChange={async (e) => {
                            await api(`/visit-templates/${detail.data.id}/visit-type`, { method: "PATCH", body: JSON.stringify({ visit_type: e.target.value }) });
                            toast({ title: "Visit type updated", tone: "success" });
                            await qc.invalidateQueries({ queryKey: ["admin-visit-templates"] });
                            await qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", detail.data.id] });
                          }}
                          className="rounded border border-slate-200 px-2 py-1 text-xs font-semibold"
                        >
                          <option value="retailer">Retailer / Chemist Visit</option>
                          <option value="doctor">Doctor Visit</option>
                          <option value="stockist">Stockist Visit</option>
                        </select>
                        <Badge tone="blue">v{(detail.data as unknown as { version_number?: number }).version_number ?? 1}</Badge>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          const res = await api<{ version_number: number }>(`/visit-templates/${detail.data.id}/publish-version`, { method: "POST" });
                          toast({ title: `Published template v${res.version_number} (past visits keep old snapshot)`, tone: "success" });
                          await qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", detail.data.id] });
                        }}
                      >
                        Publish Version
                      </Button>
                    </div>
                    <Stepper steps={STEPS} activeIndex={stepIndex} completedKeys={visited} onStepClick={goTo} allowJumpToAny />
                  </Card>

                  <Card className="p-5">
                    {STEPS[stepIndex].key === "details" && (
                      <GeneralTab
                        template={detail.data}
                        onCloned={(id) => {
                          setSelectedId(id);
                          setStepIndex(0);
                        }}
                      />
                    )}
                    {STEPS[stepIndex].key === "sections" && <SectionsTab template={detail.data} />}
                    {STEPS[stepIndex].key === "products" && (
                      <div className="space-y-6">
                        <ActiveProductsTab template={detail.data} />
                        <div className="border-t border-slate-100 pt-5">
                          <RecommendedFieldsChecklist template={detail.data} sectionKey="product_observation" />
                        </div>
                      </div>
                    )}
                    {STEPS[stepIndex].key === "competitors" && <RecommendedFieldsChecklist template={detail.data} sectionKey="competitor_observation" />}
                    {STEPS[stepIndex].key === "doctors" && <RecommendedFieldsChecklist template={detail.data} sectionKey="doctor_references" />}
                    {STEPS[stepIndex].key === "prescription" && <RecommendedFieldsChecklist template={detail.data} sectionKey="prescription_observation" />}
                    {STEPS[stepIndex].key === "outcome" && <SectionFieldsManager template={detail.data} sectionKey="visit_outcome" />}
                    {STEPS[stepIndex].key === "rules" && <RulesStep template={detail.data} />}
                    {STEPS[stepIndex].key === "preview" && <LivePreviewTab template={detail.data} />}
                  </Card>

                  <div className="sticky bottom-4 z-10 flex justify-between rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-soft backdrop-blur dark:border-line dark:bg-surface/95 dark:shadow-none">
                    <Button type="button" variant="secondary" disabled={stepIndex === 0} onClick={() => goTo(Math.max(0, stepIndex - 1))}>
                      <ArrowLeft size={15} /> Back
                    </Button>
                    <Button type="button" disabled={stepIndex === STEPS.length - 1} onClick={() => goTo(Math.min(STEPS.length - 1, stepIndex + 1))}>
                      Next <ArrowRight size={15} />
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this template?"
        description={deleteTarget ? `"${deleteTarget.name}" will be permanently removed. This cannot be undone.` : undefined}
        confirmLabel="Delete Template"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
      />
    </AppShell>
  );
}
