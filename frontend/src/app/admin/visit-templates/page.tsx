"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHelp } from "@/components/shared/PageHelp";
import { TabBar, type TabBarItem } from "@/components/shared/TabBar";
import { GeneralTab } from "@/components/visit-templates/GeneralTab";
import { SectionsTab } from "@/components/visit-templates/SectionsTab";
import { FieldsTab } from "@/components/visit-templates/FieldsTab";
import { ActiveProductsTab } from "@/components/visit-templates/ActiveProductsTab";
import { GpsRulesTab } from "@/components/visit-templates/GpsRulesTab";
import { WorkflowTab } from "@/components/visit-templates/WorkflowTab";
import { RoleVisibilityTab } from "@/components/visit-templates/RoleVisibilityTab";
import { NotificationsTab } from "@/components/visit-templates/NotificationsTab";
import { LivePreviewTab } from "@/components/visit-templates/LivePreviewTab";
import { activateVisitTemplate, createVisitTemplate, fetchVisitTemplateDetail, listVisitTemplates } from "@/lib/visitTemplateApi";

const TABS: TabBarItem[] = [
  { key: "general", label: "General" },
  { key: "sections", label: "Sections" },
  { key: "fields", label: "Fields" },
  { key: "active_products", label: "Active Products" },
  { key: "gps_rules", label: "GPS Rules" },
  { key: "workflow", label: "Workflow" },
  { key: "role_visibility", label: "Role Visibility" },
  { key: "notifications", label: "Notifications" },
  { key: "live_preview", label: "Live Preview" },
];

export default function VisitTemplatesAdminPage() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("general");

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

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Configuration</p>
          <h2 className="text-2xl font-black tracking-tight text-brand-900">Visit Templates</h2>
          <p className="text-sm text-slate-500">The single place to configure everything about how Retailer Visits behave: sections, fields, GPS rules, workflow requirements, role visibility and notifications.</p>
        </div>

        <PageHelp
          purpose="Configures the complete Retailer Visit form and its behavior -- which sections and fields field staff see, GPS strictness, what's required before submission, who can do what, and which notifications fire."
          workflow={[
            "Pick or create the template on the left",
            "General: name it and make it the company default",
            "Sections & Fields: shape the actual form",
            "Active Products, GPS Rules, Workflow, Role Visibility, Notifications: configure behavior",
            "Live Preview: check it looks right on Desktop and Mobile before field staff see it",
          ]}
          nextStep="Changes save per tab and take effect immediately for new and in-progress visits."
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
          <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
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
                  <TabBar items={TABS} activeKey={activeTab} onChange={setActiveTab} />
                  <Card className="p-5">
                    {activeTab === "general" && (
                      <GeneralTab
                        template={detail.data}
                        onCloned={(id) => {
                          setSelectedId(id);
                          setActiveTab("general");
                        }}
                      />
                    )}
                    {activeTab === "sections" && <SectionsTab template={detail.data} />}
                    {activeTab === "fields" && <FieldsTab template={detail.data} />}
                    {activeTab === "active_products" && <ActiveProductsTab template={detail.data} />}
                    {activeTab === "gps_rules" && <GpsRulesTab template={detail.data} />}
                    {activeTab === "workflow" && <WorkflowTab template={detail.data} />}
                    {activeTab === "role_visibility" && <RoleVisibilityTab template={detail.data} />}
                    {activeTab === "notifications" && <NotificationsTab template={detail.data} />}
                    {activeTab === "live_preview" && <LivePreviewTab template={detail.data} />}
                  </Card>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
