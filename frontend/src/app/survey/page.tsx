"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { DynamicSurveyForm } from "@/components/survey/DynamicSurveyForm";
import { ProductTabs } from "@/components/survey/ProductTabs";
import { SurveyEntryCard } from "@/components/survey/SurveyEntryCard";
import { SurveyProgressCard } from "@/components/survey/SurveyProgressCard";
import { StickySurveyActions } from "@/components/survey/StickySurveyActions";
import { api, downloadExport, pageUrl } from "@/lib/api";
import type { Page, Product } from "@/types/master";
import type { SurveyEntry, SurveyValue } from "@/types/survey";
import type { SurveyTemplate } from "@/types/template";

export default function SurveyPage() {
  const qc = useQueryClient();
  const [productId, setProductId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<Page<Product>>("/products?size=100") });
  const activeProduct = productId ?? products.data?.items[0]?.id;
  const templates = useQuery({ queryKey: ["templates", activeProduct], enabled: !!activeProduct, queryFn: () => api<Page<SurveyTemplate>>(pageUrl("/survey-templates", { product_id: activeProduct, size: 1 })) });
  const allEntries = useQuery({ queryKey: ["entries", "all"], queryFn: () => api<Page<SurveyEntry>>("/survey-entries?size=200") });
  const entries = useMemo(() => (allEntries.data?.items ?? []).filter((entry) => entry.product_id === activeProduct), [allEntries.data, activeProduct]);
  const template = templates.data?.items[0];
  const counts = useMemo(() => Object.fromEntries((products.data?.items ?? []).map((p) => {
    const productTemplateTarget = p.id === activeProduct ? template?.target_count ?? 40 : 40;
    return [p.id, `${(allEntries.data?.items ?? []).filter((e) => e.product_id === p.id).length}/${productTemplateTarget}`];
  })), [products.data, allEntries.data, activeProduct, template]);
  const save = useMutation({
    mutationFn: (payload: { values: SurveyValue[]; submit?: boolean }) => api<SurveyEntry>("/survey-entries", { method: "POST", body: JSON.stringify({ product_id: activeProduct, template_id: template?.id, status: payload.submit ? "submitted" : "draft", values: payload.values }) }),
    onSuccess: () => { setAdding(false); qc.invalidateQueries({ queryKey: ["entries"] }); toast({ title: "Entry saved", description: "The survey record and mapped masters were updated.", tone: "success" }); },
    onError: (error) => toast({ title: "Could not save entry", description: error instanceof Error ? error.message : "Please check the form and try again.", tone: "error" })
  });
  const exportActive = () => downloadExport("xlsx", { product_id: activeProduct }).then(() => toast({ title: "Export started", tone: "success" }));

  return (
    <AppShell>
      <ProductTabs products={products.data?.items ?? []} activeId={activeProduct} counts={counts} onChange={setProductId} />
      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_auto] md:items-center">
        <SurveyProgressCard label="Current product progress" count={entries.length} target={template?.target_count ?? 40} />
        <div className="hidden gap-2 md:flex"><Button onClick={() => setAdding(true)}><Plus size={16} /> Add Entry</Button><Button variant="secondary" onClick={exportActive}><Download size={16} /> Export XLSX</Button></div>
      </div>
      {adding && template ? <DynamicSurveyForm fields={template.fields} onSave={async (values, submit) => { await save.mutateAsync({ values, submit }); }} /> : null}
      <div className="mt-5 grid gap-3">
        {allEntries.isLoading && Array.from({ length: 3 }).map((_, i) => <Card key={i} className="h-24 animate-pulse bg-slate-100" />)}
        {entries.map((entry) => <SurveyEntryCard key={entry.id} entry={entry} />)}
        {!allEntries.isLoading && !entries.length && <Card className="p-10 text-center"><h2 className="font-bold text-brand-900">No entries yet</h2><p className="text-sm text-slate-500">Start with Add Entry and the form will follow the active product template.</p><p className="mt-2 text-xs font-semibold text-brand-700">Duplicate checks run while saving mapped master data.</p></Card>}
      </div>
      <StickySurveyActions onAdd={() => setAdding(true)} onExport={exportActive} />
    </AppShell>
  );
}