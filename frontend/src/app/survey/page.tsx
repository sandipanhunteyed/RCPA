"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, ShieldCheck } from "lucide-react";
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
    const productEntries = (allEntries.data?.items ?? []).filter((e) => e.product_id === p.id).length;
    const target = p.id === activeProduct ? template?.target_count ?? 40 : 40;
    return [p.id, `${productEntries}/${target}`];
  })), [products.data, allEntries.data, activeProduct, template]);
  const save = useMutation({
    mutationFn: (payload: { values: SurveyValue[]; submit?: boolean }) => api<SurveyEntry>("/survey-entries", { method: "POST", body: JSON.stringify({ product_id: activeProduct, template_id: template?.id, status: payload.submit ? "submitted" : "draft", values: payload.values }) }),
    onSuccess: () => { setAdding(false); qc.invalidateQueries({ queryKey: ["entries"] }); toast({ title: "Entry saved", description: "Survey record and mapped masters were updated.", tone: "success" }); },
    onError: (error) => toast({ title: "Could not save entry", description: error instanceof Error ? error.message : "Please check the form and try again.", tone: "error" })
  });
  const exportActive = () => downloadExport("xlsx", { product_id: activeProduct }).then(() => toast({ title: "Export started", description: "Filtered RCPA workbook is downloading.", tone: "success" }));

  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><ShieldCheck size={14} /> Field workflow</div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Medical RCPA Survey</h2>
          <p className="muted-copy">Capture retailer, competitor, doctor and hospital intelligence with product-specific templates.</p>
        </div>
        <div className="hidden gap-2 md:flex"><Button onClick={() => setAdding(true)}><Plus size={16} /> Add Entry</Button><Button variant="secondary" onClick={exportActive}><Download size={16} /> Export XLSX</Button></div>
      </div>
      <ProductTabs products={products.data?.items ?? []} activeId={activeProduct} counts={counts} onChange={setProductId} />
      <div className="mb-5 grid gap-4 lg:grid-cols-[360px_1fr]">
        <SurveyProgressCard label="Current product progress" count={entries.length} target={template?.target_count ?? 40} />
        <Card className="grid gap-4 p-5 md:grid-cols-3">
          <div><p className="text-xs font-black uppercase tracking-wide text-slate-400">Template</p><p className="mt-1 font-black text-brand-900">{template?.name ?? "Loading"}</p></div>
          <div><p className="text-xs font-black uppercase tracking-wide text-slate-400">Sections</p><p className="mt-1 font-black text-brand-900">Retail, Pricing, Doctor, Hospital</p></div>
          <div><p className="text-xs font-black uppercase tracking-wide text-slate-400">Status</p><p className="mt-1 font-black text-emerald-700">Online capture ready</p></div>
        </Card>
      </div>
      {adding && template ? <DynamicSurveyForm fields={template.fields} onSave={async (values, submit) => { await save.mutateAsync({ values, submit }); }} /> : null}
      <div className="mt-5 grid gap-3">
        {allEntries.isLoading && Array.from({ length: 3 }).map((_, i) => <Card key={i} className="h-28 skeleton" />)}
        {entries.map((entry) => <SurveyEntryCard key={entry.id} entry={entry} />)}
        {!allEntries.isLoading && !entries.length && <Card className="p-10 text-center"><div className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Plus size={22} /></div><h2 className="mt-4 font-black text-brand-900">No entries for this product yet</h2><p className="muted-copy mx-auto mt-1 max-w-md">Start with Add Entry. The form follows the selected product template and keeps historical survey values intact.</p></Card>}
      </div>
      <StickySurveyActions onAdd={() => setAdding(true)} onExport={exportActive} />
    </AppShell>
  );
}
