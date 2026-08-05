"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers3, Plus, SquareStack } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { TemplateBuilder } from "@/components/templates/TemplateBuilder";
import { LegacyBadge } from "@/components/shared/LegacyBadge";
import { api, pageUrl } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import type { Page, Product } from "@/types/master";
import type { SurveyTemplate, TemplateField } from "@/types/template";

function nextFieldKey(field: TemplateField, fields: TemplateField[]) {
  const base = `${field.field_key}_copy`;
  let candidate = base;
  let counter = 2;
  const used = new Set(fields.map((item) => item.field_key));
  while (used.has(candidate)) {
    candidate = `${base}_${counter}`;
    counter += 1;
  }
  return candidate;
}

function CreateTemplateDialog({ open, products, templates, defaultProductId, onClose, onCreate }: { open: boolean; products: Product[]; templates: SurveyTemplate[]; defaultProductId?: string; onClose: () => void; onCreate: (values: { product_id: string; name: string; description?: string; target_count: number; fields: Partial<TemplateField>[] }) => Promise<void> }) {
  const [mode, setMode] = useState<"empty" | "clone">("empty");
  const [selectedProduct, setSelectedProduct] = useState(defaultProductId ?? products[0]?.id ?? "");
  const [cloneTemplateId, setCloneTemplateId] = useState(templates[0]?.id ?? "");

  useEffect(() => {
    if (open) {
      setSelectedProduct(defaultProductId ?? products[0]?.id ?? "");
      setCloneTemplateId(templates[0]?.id ?? "");
      setMode("empty");
    }
  }, [open, defaultProductId, products, templates]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4 backdrop-blur-sm dark:bg-black/60">
      <form
        className="w-full max-w-2xl rounded-2xl border border-white/70 bg-white p-6 shadow-soft dark:border-line dark:bg-surface dark:shadow-none"
        onSubmit={async (event) => {
          event.preventDefault();
          const fd = new FormData(event.currentTarget);
          const sourceTemplate = templates.find((item) => item.id === String(fd.get("clone_template_id") || ""));
          const fields = mode === "clone" && sourceTemplate
            ? sourceTemplate.fields.map((field) => ({
                field_key: field.field_key,
                label: field.label,
                field_type: field.field_type,
                required: field.required,
                sort_order: field.sort_order,
                placeholder: field.placeholder,
                options_source: field.options_source,
                options_json: field.options_json,
                auto_master_mapping: field.auto_master_mapping,
                section: field.section,
                is_active: field.is_active,
              }))
            : [];
          await onCreate({
            product_id: String(fd.get("product_id")),
            name: String(fd.get("name")),
            description: String(fd.get("description") || ""),
            target_count: Number(fd.get("target_count") || 40),
            fields,
          });
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-brand-900">Create Template</h2>
            <p className="muted-copy mt-1">Start empty or clone an existing setup for faster product onboarding.</p>
          </div>
          <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div><label>Product</label><select name="product_id" value={selectedProduct} onChange={(event) => setSelectedProduct(event.target.value)} required>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></div>
          <div><label>Template Name</label><input name="name" placeholder="Absoliv RCPA Template" required /></div>
          <div><label>Target Count</label><input name="target_count" type="number" min="1" defaultValue={40} required /></div>
          <div><label>Description</label><input name="description" placeholder="Used by field staff for daily RCPA capture" /></div>
        </div>
        <div className="mt-5 rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
          <p className="text-sm font-black text-brand-900">How should this template start?</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className={`rounded-2xl border p-4 text-sm ${mode === "empty" ? "border-brand-200 bg-white dark:bg-surface" : "border-slate-200 bg-slate-50"}`}>
              <input type="radio" className="mr-2" checked={mode === "empty"} onChange={() => setMode("empty")} />
              Start Empty
              <p className="mt-1 text-xs text-slate-500">Create the template with no fields, then add fields section by section.</p>
            </label>
            <label className={`rounded-2xl border p-4 text-sm ${mode === "clone" ? "border-brand-200 bg-white dark:bg-surface" : "border-slate-200 bg-slate-50"}`}>
              <input type="radio" className="mr-2" checked={mode === "clone"} onChange={() => setMode("clone")} />
              Clone Existing Template
              <p className="mt-1 text-xs text-slate-500">Copy field setup, mappings, ordering, and sections from another template.</p>
            </label>
          </div>
          {mode === "clone" && (
            <div className="mt-4">
              <label>Clone From Existing Template</label>
              <select name="clone_template_id" value={cloneTemplateId} onChange={(event) => setCloneTemplateId(event.target.value)} required>
                {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
            </div>
          )}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button><Plus size={16} /> Create Template</Button>
        </div>
      </form>
    </div>
  );
}

export default function TemplatesPage() {
  const qc = useQueryClient();
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<Page<Product>>("/products?size=100") });
  const [productId, setProductId] = useState<string>();
  const [templateId, setTemplateId] = useState<string>();
  const [showCreateTemplate, setShowCreateTemplate] = useState(false);

  const productItems = useMemo(() => normalizeApiList<Product>(products.data), [products.data]);
  const activeProduct = productId ?? productItems[0]?.id;
  const templates = useQuery({ queryKey: ["templates", activeProduct], enabled: !!activeProduct, queryFn: () => api<Page<SurveyTemplate>>(pageUrl("/survey-templates", { product_id: activeProduct, size: 100 })) });
  const allTemplates = useQuery({ queryKey: ["templates", "all"], queryFn: () => api<Page<SurveyTemplate>>(pageUrl("/survey-templates", { size: 200 })) });
  const templateItems = useMemo(() => normalizeApiList<SurveyTemplate>(templates.data), [templates.data]);
  const template = templateItems.find((item) => item.id === templateId) ?? templateItems[0];

  useEffect(() => {
    if (!productId && productItems[0]?.id) {
      setProductId(productItems[0].id);
    }
  }, [productId, productItems]);

  useEffect(() => {
    if (templateItems.length === 0) {
      setTemplateId(undefined);
      return;
    }
    if (!templateItems.some((item) => item.id === templateId)) {
      setTemplateId(templateItems[0].id);
    }
  }, [templateId, templateItems]);

  const refreshTemplates = () => {
    void qc.invalidateQueries({ queryKey: ["templates"] });
  };

  const createTemplate = useMutation({
    mutationFn: (values: { product_id: string; name: string; description?: string; target_count: number; fields: Partial<TemplateField>[] }) => api<SurveyTemplate>("/survey-templates", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: (created) => {
      setProductId(created.product_id);
      setTemplateId(created.id);
      setShowCreateTemplate(false);
      refreshTemplates();
      toast({ title: "Template created", description: `${created.name} is ready to configure.`, tone: "success" });
    },
    onError: (error) => toast({ title: "Could not create template", description: error instanceof Error ? error.message : "Please review the form.", tone: "error" })
  });

  const createField = useMutation({ mutationFn: (values: Partial<TemplateField>) => api(`/survey-templates/${template?.id}/fields`, { method: "POST", body: JSON.stringify(values) }), onSuccess: () => { refreshTemplates(); toast({ title: "Field added", tone: "success" }); } });
  const updateField = useMutation({ mutationFn: ({ id, values }: { id: string; values: Partial<TemplateField> }) => api(`/survey-template-fields/${id}`, { method: "PATCH", body: JSON.stringify(values) }), onSuccess: () => { refreshTemplates(); toast({ title: "Field updated", tone: "success" }); } });
  const deleteField = useMutation({ mutationFn: (id: string) => api(`/survey-template-fields/${id}`, { method: "DELETE" }), onSuccess: () => { refreshTemplates(); toast({ title: "Field removed from new forms", tone: "success" }); } });
  const reorderFields = useMutation({ mutationFn: (fields: TemplateField[]) => api("/survey-template-fields/reorder", { method: "POST", body: JSON.stringify({ fields: fields.map((field) => ({ field_id: field.id, sort_order: field.sort_order })) }) }), onSuccess: () => refreshTemplates() });

  const duplicateField = useMutation({
    mutationFn: async (source: TemplateField) => {
      if (!template) return;
      const key = nextFieldKey(source, template.fields);
      await api(`/survey-templates/${template.id}/fields`, {
        method: "POST",
        body: JSON.stringify({
          field_key: key,
          label: `${source.label} Copy`,
          field_type: source.field_type,
          required: source.required,
          sort_order: source.sort_order + 1,
          placeholder: source.placeholder,
          options_source: source.options_source,
          options_json: source.options_json,
          auto_master_mapping: source.auto_master_mapping,
          section: source.section,
          is_active: source.is_active,
        })
      });
    },
    onSuccess: () => {
      refreshTemplates();
      toast({ title: "Field duplicated", description: "The copy has been added after the original field. You can edit it now.", tone: "success" });
    }
  });

  const productCards = productItems;
  const cloneCandidates = useMemo(() => normalizeApiList<SurveyTemplate>(allTemplates.data), [allTemplates.data]);

  return (
    <AppShell>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><Layers3 size={14} /> Form builder</div>
            <LegacyBadge />
          </div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-brand-900">Survey Template Builder</h2>
          <p className="muted-copy">Configure section-wise RCPA forms that match the live web survey experience.</p>
        </div>
        <Button onClick={() => setShowCreateTemplate(true)}><Plus size={16} /> New Template</Button>
      </div>

      <Card className="mb-5 p-3">
        <div className="flex gap-2 overflow-x-auto">
          {productCards.map((product) => (
            <button key={product.id} onClick={() => setProductId(product.id)} className={`min-w-[190px] rounded-xl px-4 py-3 text-left transition ${activeProduct === product.id ? "bg-brand-600 text-white shadow-soft" : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800"}`}>
              <p className="text-sm font-black">{product.name}</p>
              <p className="text-xs font-semibold opacity-75">{activeProduct === product.id ? `${templateItems.length} templates` : "Product templates"}</p>
            </button>
          ))}
        </div>
      </Card>

      <Card className="mb-5 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-slate-400">Selected template</p>
            <h3 className="mt-1 text-lg font-black text-brand-900">{template?.name ?? "No template selected"}</h3>
            <p className="text-sm text-slate-500">{template?.description || "Choose a template to edit its section-wise survey fields and live preview."}</p>
          </div>
          <div className="w-full max-w-md">
            <label>Template</label>
            <select value={template?.id ?? ""} onChange={(event) => setTemplateId(event.target.value)} disabled={templateItems.length === 0}>
              {templateItems.length === 0 && <option value="">No templates for this product</option>}
              {templateItems.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
        </div>
      </Card>

      <TemplateBuilder
        template={template}
        onCreateField={(values) => createField.mutateAsync(values).then(() => undefined)}
        onUpdateField={(id, values) => updateField.mutateAsync({ id, values }).then(() => undefined)}
        onDeleteField={(id) => deleteField.mutateAsync(id).then(() => undefined)}
        onDuplicateField={(field) => duplicateField.mutateAsync(field).then(() => undefined)}
        onReorderFields={(fields) => reorderFields.mutateAsync(fields).then(() => undefined)}
      />

      <CreateTemplateDialog
        open={showCreateTemplate}
        products={productCards}
        templates={cloneCandidates}
        defaultProductId={activeProduct}
        onClose={() => setShowCreateTemplate(false)}
        onCreate={(values) => createTemplate.mutateAsync(values).then(() => undefined)}
      />
    </AppShell>
  );
}
