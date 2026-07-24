"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfiguredField } from "@/components/retailer-visits/ConfiguredField";
import { ObservationRowShell } from "@/components/retailer-visits/ObservationRowShell";
import { useChildRowMutations } from "@/components/retailer-visits/useChildRowMutations";
import { competitorRowApi } from "@/lib/retailerVisitApi";
import { useCompanies, useCompetitors, useProducts } from "@/lib/visitMasterOptions";
import { effectiveFields, splitFieldValues } from "@/lib/visitTemplateConfig";
import type { RetailerVisitCompetitor, RetailerVisitDetail } from "@/types/retailerVisit";
import type { VisitTemplateSection } from "@/types/visitTemplate";

const IDENTITY_KEYS = ["competitor_product_id", "brand_name", "mapped_product_id", "competitor_company_id"];

function rowValues(row: RetailerVisitCompetitor): Record<string, unknown> {
  return {
    pack: row.pack,
    strength: row.strength,
    mrp: row.mrp,
    ptr: row.ptr,
    pts: row.pts,
    stock_qty: row.stock_qty,
    monthly_sale_qty: row.monthly_sale_qty,
    estimated_prescription_count: row.estimated_prescription_count,
    scheme: row.scheme,
    remarks: row.remarks,
    ...row.custom_values,
  };
}

function CompetitorRow({
  row,
  fields,
  readOnly,
  competitorName,
  update,
  remove,
}: {
  row: RetailerVisitCompetitor;
  fields: ReturnType<typeof effectiveFields>;
  readOnly: boolean;
  competitorName: string;
  update: ReturnType<typeof useChildRowMutations<RetailerVisitCompetitor>>["update"];
  remove: ReturnType<typeof useChildRowMutations<RetailerVisitCompetitor>>["remove"];
}) {
  const [draft, setDraft] = useState<Record<string, unknown>>(() => rowValues(row));
  useEffect(() => setDraft(rowValues(row)), [row.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(draft) !== JSON.stringify(rowValues(row));
  const saving = update.isPending && update.variables?.rowId === row.id;
  const deleting = remove.isPending && remove.variables === row.id;

  function handleSave() {
    const { typed, custom } = splitFieldValues("competitor_observation", draft);
    update.mutate({ rowId: row.id, payload: { ...typed, custom_values: custom } });
  }

  return (
    <ObservationRowShell title={competitorName} dirty={dirty} saving={saving} deleting={deleting} readOnly={readOnly} onSave={handleSave} onDelete={() => remove.mutate(row.id)}>
      {fields.map((field) => (
        <ConfiguredField key={field.id} field={field} value={draft[field.field_key]} onChange={(value) => setDraft((prev) => ({ ...prev, [field.field_key]: value }))} disabled={readOnly} />
      ))}
    </ObservationRowShell>
  );
}

export function CompetitorObservationSection({ visit, section, readOnly }: { visit: RetailerVisitDetail; section: VisitTemplateSection | undefined; readOnly: boolean }) {
  const { create, update, remove } = useChildRowMutations<RetailerVisitCompetitor>(visit.id, competitorRowApi);
  const fields = useMemo(() => effectiveFields(section).filter((field) => !IDENTITY_KEYS.includes(field.field_key)), [section]);
  const competitors = useCompetitors();
  const products = useProducts();
  const companies = useCompanies();

  const [competitorProductId, setCompetitorProductId] = useState("");
  const [brandName, setBrandName] = useState("");
  const [mappedProductId, setMappedProductId] = useState("");
  const [competitorCompanyId, setCompetitorCompanyId] = useState("");

  const nameFor = (row: RetailerVisitCompetitor) => {
    if (row.brand_name) return row.brand_name;
    const found = competitors.data?.find((item) => item.id === row.competitor_product_id);
    return found?.name ?? "Competitor";
  };

  function handleAdd() {
    if (!competitorProductId && !brandName.trim()) return;
    create.mutate({
      competitor_product_id: competitorProductId || undefined,
      brand_name: brandName.trim() || undefined,
      mapped_product_id: mappedProductId || undefined,
      competitor_company_id: competitorCompanyId || undefined,
    });
    setCompetitorProductId("");
    setBrandName("");
    setMappedProductId("");
    setCompetitorCompanyId("");
  }

  return (
    <div className="space-y-3">
      {visit.competitors.map((row) => (
        <CompetitorRow key={row.id} row={row} fields={fields} readOnly={readOnly} competitorName={nameFor(row)} update={update} remove={remove} />
      ))}
      {!visit.competitors.length && <p className="text-sm text-slate-500">No competitor observations added yet.</p>}

      {!readOnly && (
        <div className="rounded-xl border border-dashed border-slate-300 p-3">
          <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">Add competitor observation</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm" htmlFor="competitor-select">
              <span className="text-xs text-slate-500">Competitor product (official master)</span>
              <select id="competitor-select" value={competitorProductId} onChange={(event) => setCompetitorProductId(event.target.value)}>
                <option value="">Select competitor product...</option>
                {competitors.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm" htmlFor="brand-name">
              <span className="text-xs text-slate-500">Or manual brand name</span>
              <input id="brand-name" value={brandName} onChange={(event) => setBrandName(event.target.value)} placeholder="Brand name" />
            </label>
            <label className="block text-sm" htmlFor="mapped-product">
              <span className="text-xs text-slate-500">Mapped company product (optional)</span>
              <select id="mapped-product" value={mappedProductId} onChange={(event) => setMappedProductId(event.target.value)}>
                <option value="">None</option>
                {products.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm" htmlFor="competitor-company">
              <span className="text-xs text-slate-500">Competitor company (optional)</span>
              <select id="competitor-company" value={competitorCompanyId} onChange={(event) => setCompetitorCompanyId(event.target.value)}>
                <option value="">None</option>
                {companies.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!competitorProductId && !brandName.trim() && <p className="mt-2 text-xs text-amber-600">Select a competitor product or enter a brand name.</p>}
          <Button type="button" variant="secondary" className="mt-2" disabled={(!competitorProductId && !brandName.trim()) || create.isPending} onClick={handleAdd}>
            <Plus size={15} /> Add Competitor
          </Button>
        </div>
      )}

      <p className="text-xs text-slate-400">New competitor master requests will be added in Phase 6.</p>
    </div>
  );
}
