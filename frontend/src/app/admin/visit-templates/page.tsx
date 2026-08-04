"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHelp } from "@/components/shared/PageHelp";
import { Stepper, type StepperStep } from "@/components/shared/Stepper";
import { GeneralTab } from "@/components/visit-templates/GeneralTab";
import { SectionsTab } from "@/components/visit-templates/SectionsTab";
import { ActiveProductsTab } from "@/components/visit-templates/ActiveProductsTab";
import { RecommendedFieldsChecklist } from "@/components/visit-templates/RecommendedFieldsChecklist";
import { SectionFieldsManager } from "@/components/visit-templates/SectionFieldsManager";
import { RulesStep } from "@/components/visit-templates/RulesStep";
import { LivePreviewTab } from "@/components/visit-templates/LivePreviewTab";
import { activateVisitTemplate, createVisitTemplate, fetchVisitTemplateDetail, listVisitTemplates } from "@/lib/visitTemplateApi";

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

  const templates = useQuery({ queryKey: ["admin-visit-templates"], queryFn: listVisitTemplates });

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
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Configuration</p>
          <h2 className="text-2xl font-black tracking-tight text-brand-900">Visit Templates</h2>
          <p className="text-sm text-slate-500">Configure the Retailer Visit form in the same order field staff perform a visit -- from the basics through to what they see on submission.</p>
        </div>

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
          <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
            <Card className="divide-y divide-slate-100 p-0">
              {templates.data.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  className={`flex w-full items-center justify-between gap-2 p-3 text-left hover:bg-brand-50/40 ${activeId === template.id ? "bg-brand-50/60" : ""}`}
                  onClick={() => setSelectedId(template.id)}
                >
                  <span className="font-bold text-slate-800">{template.name}</span>
                  {template.is_default && template.is_active ? <Badge tone="green">Default</Badge> : <Badge tone="slate">Inactive</Badge>}
                </button>
              ))}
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

                  <div className="sticky bottom-4 z-10 flex justify-between rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-soft backdrop-blur">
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
    </AppShell>
  );
}
