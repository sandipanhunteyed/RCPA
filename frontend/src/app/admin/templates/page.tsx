"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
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
      <div className="mb-4 flex gap-2 overflow-x-auto">{products.data?.items.map((p) => <button key={p.id} onClick={() => setProductId(p.id)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${active === p.id ? "bg-brand-600 text-white" : "bg-white text-slate-600"}`}>{p.name}</button>)}</div>
      <TemplateBuilder template={template} onCreateField={(values) => create.mutate(values)} onUpdateField={(id, values) => update.mutate({ id, values })} onDeleteField={(id) => remove.mutate(id)} onReorderFields={(fields) => reorder.mutate(fields)} />
    </AppShell>
  );
}