"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Plus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHelp } from "@/components/shared/PageHelp";
import { activateVisitTemplate, createVisitTemplate, fetchVisitTemplateDetail, listVisitTemplates, setVisitTemplateActiveProducts } from "@/lib/visitTemplateApi";
import { useProducts } from "@/lib/visitMasterOptions";

export default function VisitTemplatesAdminPage() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);

  const templates = useQuery({ queryKey: ["admin-visit-templates"], queryFn: listVisitTemplates });
  const products = useProducts();

  const defaultTemplate = templates.data?.find((item) => item.is_default && item.is_active);
  const activeId = selectedId ?? defaultTemplate?.id ?? templates.data?.[0]?.id ?? null;

  const detail = useQuery({
    queryKey: ["admin-visit-template-detail", activeId],
    queryFn: () => fetchVisitTemplateDetail(activeId!),
    enabled: Boolean(activeId),
  });

  useEffect(() => {
    setSelectedProductIds(detail.data?.active_products.map((item) => item.product_id) ?? []);
  }, [detail.data]);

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

  const activate = useMutation({
    mutationFn: (id: string) => activateVisitTemplate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-visit-templates"] });
      qc.invalidateQueries({ queryKey: ["default-visit-template"] });
      qc.invalidateQueries({ queryKey: ["admin-visit-template-detail"] });
      toast({ title: "Template activated as the company default", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not activate the template", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const saveProducts = useMutation({
    mutationFn: () => setVisitTemplateActiveProducts(activeId!, selectedProductIds),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", activeId] });
      qc.invalidateQueries({ queryKey: ["default-visit-template"] });
      toast({ title: "Active products saved", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save active products", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  function toggleProduct(productId: string) {
    setSelectedProductIds((current) => (current.includes(productId) ? current.filter((id) => id !== productId) : [...current, productId]));
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Configuration</p>
          <h2 className="text-2xl font-black tracking-tight text-brand-900">Visit Templates</h2>
          <p className="text-sm text-slate-500">Every company needs exactly one active default Visit Template with active products assigned before field users can create Retailer Visits.</p>
        </div>

        <PageHelp
          purpose="Controls which sections Retailer Visits show (Product/Competitor/Doctor/Prescription observations, Visit Outcome) and which products field staff can log against."
          workflow={["Create a default Visit Template (sections are added automatically)", "Assign the active products field staff should be able to log", "Field users can now create Retailer Visits"]}
          nextStep="If no default template exists yet, create one below, then assign active products."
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
          <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
            <Card className="divide-y divide-slate-100 p-0">
              {templates.data.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  className={`flex w-full items-center justify-between gap-2 p-3 text-left hover:bg-brand-50/40 ${activeId === template.id ? "bg-brand-50/60" : ""}`}
                  onClick={() => setSelectedId(template.id)}
                >
                  <span className="font-bold text-slate-800">{template.name}</span>
                  <span className="flex gap-1">
                    {template.is_default && template.is_active ? <Badge tone="green">Default</Badge> : <Badge tone="slate">Inactive</Badge>}
                  </span>
                </button>
              ))}
              {!defaultTemplate && (
                <div className="p-3">
                  <Button type="button" variant="secondary" className="w-full" disabled={createDefault.isPending} onClick={() => createDefault.mutate()}>
                    <Plus size={14} /> New Template
                  </Button>
                </div>
              )}
            </Card>

            <Card className="space-y-4 p-5">
              {detail.isLoading || !detail.data ? (
                <p className="text-sm text-slate-500">Select a template to manage it.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-black text-brand-900">{detail.data.name}</h3>
                      <p className="text-xs text-slate-500">{detail.data.sections.filter((s) => s.is_enabled).length} sections enabled</p>
                    </div>
                    {detail.data.is_default && detail.data.is_active ? (
                      <Badge tone="green">
                        <span className="flex items-center gap-1">
                          <CheckCircle2 size={13} /> Company Default
                        </span>
                      </Badge>
                    ) : (
                      <Button type="button" disabled={activate.isPending} onClick={() => activate.mutate(detail.data!.id)}>
                        {activate.isPending ? "Activating..." : "Make Default"}
                      </Button>
                    )}
                  </div>

                  <div className="border-t border-slate-100 pt-4">
                    <p className="text-xs font-black uppercase tracking-wide text-slate-400">Active Products</p>
                    <p className="mt-1 text-sm text-slate-500">Field staff can only log Product Observations for products checked here.</p>
                    {!products.data?.length ? (
                      <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
                        No products exist yet. Add products from Masters before assigning active products.
                      </p>
                    ) : (
                      <div className="mt-3 grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
                        {products.data.map((product) => (
                          <label key={product.id} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm">
                            <input type="checkbox" checked={selectedProductIds.includes(product.id)} onChange={() => toggleProduct(product.id)} />
                            {product.name}
                          </label>
                        ))}
                      </div>
                    )}
                    <Button type="button" className="mt-3" disabled={saveProducts.isPending} onClick={() => saveProducts.mutate()}>
                      {saveProducts.isPending ? "Saving..." : "Save Active Products"}
                    </Button>
                  </div>
                </>
              )}
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
