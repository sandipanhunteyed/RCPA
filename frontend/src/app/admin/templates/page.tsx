"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers3, Plus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TemplateBuilder } from "@/components/templates/TemplateBuilder";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import type { Page, Product } from "@/types/master";
import type { SurveyTemplate, TemplateField } from "@/types/template";

export default function TemplatesPage() {
  const qc = useQueryClient();
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<Page<Product>>("/products?size=100") });
  const [productId, setProductId] = useState<string>();
  const active = productId ?? products.data?.items[0]?.id;
  const templates = useQuery({ queryKey: ["templates", active], enabled: !!active, queryFn: () => api<Page<SurveyTemplate>>(pageUrl("/survey-templates", { product_id: active, size: 1 })) });
  const template = templates.data?.items[0];
  const refresh = () => qc.invalidateQueries({ queryKey: ["templates"] });
  const create = useMutation({ mutationFn: (values: Partial<TemplateField>) => api(`/survey-templates/${template?.id}/fields`, { method: "POST", body: JSON.stringify(values) }), onSuccess: () => { refresh(); toast({ title: "Field added", tone: "success" }); } });
  const update = useMutation({ mutationFn: ({ id, values }: { id: string; values: Partial<TemplateField> }) => api(`/survey-template-fields/${id}`, { method: "PATCH", body: JSON.stringify(values) }), onSuccess: () => { refresh(); toast({ title: "Field updated", tone: "success" }); } });
  const remove = useMutation({ mutationFn: (id: string) => api(`/survey-template-fields/${id}`, { method: "DELETE" }), onSuccess: () => { refresh(); toast({ title: "Field deleted", tone: "success" }); } });
  const reorder = useMutation({ mutationFn: (fields: TemplateField[]) => api("/survey-template-fields/reorder", { method: "POST", body: JSON.stringify({ fields: fields.map((field) => ({ field_id: field.id, sort_order: field.sort_order })) }) }), onSuccess: refresh });
  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"><div><div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><Layers3 size={14} /> Form builder</div><h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Survey Template Builder</h2><p className="muted-copy">Configure product-wise RCPA forms with sections, mappings, dropdown sources and live previews.</p></div><Button variant="secondary"><Plus size={16} /> New Template</Button></div>
      <Card className="mb-5 p-3"><div className="flex gap-2 overflow-x-auto">{products.data?.items.map((p) => <button key={p.id} onClick={() => setProductId(p.id)} className={`min-w-[190px] rounded-xl px-4 py-3 text-left transition ${active === p.id ? "bg-brand-600 text-white shadow-soft" : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800"}`}><p className="text-sm font-black">{p.name}</p><p className="text-xs font-semibold opacity-75">{active === p.id ? `${template?.fields.length ?? 0} fields configured` : "Product template"}</p></button>)}</div></Card>
      <TemplateBuilder template={template} onCreateField={(values) => create.mutate(values)} onUpdateField={(id, values) => update.mutate({ id, values })} onDeleteField={(id) => remove.mutate(id)} onReorderFields={(fields) => reorder.mutate(fields)} />
    </AppShell>
  );
}
