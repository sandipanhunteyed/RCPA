"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfiguredField } from "@/components/retailer-visits/ConfiguredField";
import { ObservationRowShell } from "@/components/retailer-visits/ObservationRowShell";
import { useChildRowMutations } from "@/components/retailer-visits/useChildRowMutations";
import { fetchCurrentProductPrice } from "@/lib/productPriceApi";
import { productRowApi } from "@/lib/retailerVisitApi";
import { effectiveFields, splitFieldValues } from "@/lib/visitTemplateConfig";
import type { RetailerVisitDetail, RetailerVisitProduct } from "@/types/retailerVisit";
import type { VisitTemplateActiveProduct, VisitTemplateSection } from "@/types/visitTemplate";

function rowValues(row: RetailerVisitProduct): Record<string, unknown> {
  return {
    stock_available: row.stock_available,
    current_stock_qty: row.current_stock_qty,
    monthly_sale_qty: row.monthly_sale_qty,
    purchase_qty: row.purchase_qty,
    retailer_order_qty: row.retailer_order_qty,
    estimated_prescription_count: row.estimated_prescription_count,
    mrp: row.mrp,
    ptr: row.ptr,
    pts: row.pts,
    scheme: row.scheme,
    availability_status: row.availability_status,
    observation: row.observation,
    ...row.custom_values,
  };
}

function ProductRow({
  row,
  productName,
  fields,
  readOnly,
  update,
  remove,
  defaultExpanded,
}: {
  row: RetailerVisitProduct;
  productName: string;
  fields: ReturnType<typeof effectiveFields>;
  readOnly: boolean;
  update: ReturnType<typeof useChildRowMutations<RetailerVisitProduct>>["update"];
  remove: ReturnType<typeof useChildRowMutations<RetailerVisitProduct>>["remove"];
  defaultExpanded: boolean;
}) {
  const [draft, setDraft] = useState<Record<string, unknown>>(() => rowValues(row));
  useEffect(() => setDraft(rowValues(row)), [row.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = JSON.stringify(draft) !== JSON.stringify(rowValues(row));
  const saving = update.isPending && update.variables?.rowId === row.id;
  const deleting = remove.isPending && remove.variables === row.id;

  function handleSave() {
    const { typed, custom } = splitFieldValues("product_observation", draft);
    update.mutate({ rowId: row.id, payload: { ...typed, custom_values: custom } });
  }

  return (
    <ObservationRowShell title={productName} dirty={dirty} saving={saving} deleting={deleting} readOnly={readOnly} onSave={handleSave} onDelete={() => remove.mutate(row.id)} defaultExpanded={defaultExpanded}>
      {fields.map((field) => (
        <ConfiguredField key={field.id} field={field} value={draft[field.field_key]} onChange={(value) => setDraft((prev) => ({ ...prev, [field.field_key]: value }))} disabled={readOnly} />
      ))}
    </ObservationRowShell>
  );
}

export function ProductObservationSection({
  visit,
  section,
  activeProducts,
  readOnly,
}: {
  visit: RetailerVisitDetail;
  section: VisitTemplateSection | undefined;
  activeProducts: VisitTemplateActiveProduct[];
  readOnly: boolean;
}) {
  const { create, update, remove } = useChildRowMutations<RetailerVisitProduct>(visit.id, productRowApi);
  const fields = useMemo(() => effectiveFields(section).filter((field) => field.field_key !== "product_id"), [section]);
  const [selected, setSelected] = useState("");
  const [resolvingPrice, setResolvingPrice] = useState(false);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const usedProductIds = new Set(visit.products.map((row) => row.product_id));
  const availableToAdd = activeProducts.filter((product) => !usedProductIds.has(product.product_id));
  const nameFor = (productId: string) => activeProducts.find((product) => product.product_id === productId)?.product_name ?? "Product";

  async function handleAddProduct() {
    if (!selected) return;
    const productId = selected;
    setSelected("");
    let payload: Record<string, unknown> = { product_id: productId };
    setResolvingPrice(true);
    try {
      const price = await fetchCurrentProductPrice(productId);
      if (price) payload = { ...payload, mrp: price.mrp, ptr: price.ptr, pts: price.pts, product_price_id: price.id };
    } catch {
      // No active price configured for this product yet -- add the row with blank pricing,
      // still fully editable by the MR, same as before pricing existed.
    } finally {
      setResolvingPrice(false);
    }
    create.mutate(payload, { onSuccess: (newRow) => setJustAddedId(newRow.id) });
  }

  return (
    <div className="space-y-3">
      {!activeProducts.length && (
        <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
          No active products are configured for this visit template. Ask an administrator to configure products.
        </p>
      )}

      {visit.products.map((row) => (
        <ProductRow key={row.id} row={row} productName={nameFor(row.product_id)} fields={fields} readOnly={readOnly} update={update} remove={remove} defaultExpanded={row.id === justAddedId} />
      ))}

      {!visit.products.length && <p className="text-sm text-slate-500">No product observations added yet.</p>}

      {!readOnly && availableToAdd.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Select a product to add" value={selected} onChange={(event) => setSelected(event.target.value)} className="min-w-[220px]">
            <option value="">Select a product to add...</option>
            {availableToAdd.map((product) => (
              <option key={product.product_id} value={product.product_id}>
                {product.product_name}
              </option>
            ))}
          </select>
          <Button type="button" variant="secondary" disabled={!selected || create.isPending || resolvingPrice} onClick={handleAddProduct}>
            <Plus size={15} /> {resolvingPrice ? "Resolving price..." : "Add Product"}
          </Button>
        </div>
      )}
    </div>
  );
}
