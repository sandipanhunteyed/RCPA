"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHelp } from "@/components/shared/PageHelp";
import { useProducts } from "@/lib/visitMasterOptions";
import { createProductPrice, deactivateProductPrice, fetchProductPrices, updateProductPrice } from "@/lib/productPriceApi";
import type { ProductPrice, ProductPriceCreatePayload, ProductPriceUpdatePayload } from "@/types/productPrice";

function money(value: string | null) {
  if (value === null || value === undefined || value === "") return "-";
  const numeric = Number(value);
  return Number.isNaN(numeric) ? "-" : `₹${numeric.toFixed(2)}`;
}

function formatDate(value: string | null) {
  if (!value) return "-";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

const EMPTY_FORM = { price_list_name: "Standard", mrp: "", ptr: "", pts: "", distributor_price: "", retailer_price: "", tax_percent: "", effective_from: new Date().toISOString().slice(0, 10) };

function ProductPricesPageContent() {
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  const products = useProducts();
  const [productId, setProductId] = useState(() => searchParams.get("product") ?? "");
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const prices = useQuery({
    queryKey: ["product-prices", productId],
    queryFn: () => fetchProductPrices({ product_id: productId || undefined, size: 100 }),
  });

  const productList = useMemo(() => (products.data ?? []).slice().sort((a, b) => a.name.localeCompare(b.name)), [products.data]);
  const selectedProduct = productList.find((product) => product.id === productId);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["product-prices"] });

  const create = useMutation({
    mutationFn: (payload: ProductPriceCreatePayload) => createProductPrice(payload),
    onSuccess: () => {
      invalidate();
      setForm(EMPTY_FORM);
      toast({ title: "Price saved", description: "The previous default price has been end-dated automatically.", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save price", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const update = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ProductPriceUpdatePayload }) => updateProductPrice(id, payload),
    onSuccess: () => {
      invalidate();
      setEditingPriceId(null);
      setForm(EMPTY_FORM);
      toast({ title: "Price updated", description: "Product price details have been updated.", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not update price", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const deactivate = useMutation({
    mutationFn: (id: string) => deactivateProductPrice(id),
    onSuccess: () => {
      invalidate();
      toast({ title: "Price deactivated", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not deactivate price", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  function startEdit(price: ProductPrice) {
    setEditingPriceId(price.id);
    setForm({
      price_list_name: price.price_list_name ?? "Standard",
      mrp: price.mrp ?? "",
      ptr: price.ptr ?? "",
      pts: price.pts ?? "",
      distributor_price: price.distributor_price ?? "",
      retailer_price: price.retailer_price ?? "",
      tax_percent: price.tax_percent ?? "",
      effective_from: price.effective_from,
    });
  }

  function cancelEdit() {
    setEditingPriceId(null);
    setForm(EMPTY_FORM);
  }

  function submit() {
    if (!productId) return;
    if (editingPriceId) {
      update.mutate({
        id: editingPriceId,
        payload: {
          price_list_name: form.price_list_name || null,
          mrp: form.mrp ? Number(form.mrp) : null,
          ptr: form.ptr ? Number(form.ptr) : null,
          pts: form.pts ? Number(form.pts) : null,
          distributor_price: form.distributor_price ? Number(form.distributor_price) : null,
          retailer_price: form.retailer_price ? Number(form.retailer_price) : null,
          tax_percent: form.tax_percent ? Number(form.tax_percent) : null,
          effective_from: form.effective_from,
        },
      });
      return;
    }
    const payload: ProductPriceCreatePayload = {
      product_id: productId,
      price_list_name: form.price_list_name || null,
      mrp: form.mrp ? Number(form.mrp) : null,
      ptr: form.ptr ? Number(form.ptr) : null,
      pts: form.pts ? Number(form.pts) : null,
      distributor_price: form.distributor_price ? Number(form.distributor_price) : null,
      retailer_price: form.retailer_price ? Number(form.retailer_price) : null,
      tax_percent: form.tax_percent ? Number(form.tax_percent) : null,
      effective_from: form.effective_from,
      is_active: true,
    };
    create.mutate(payload);
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Masters</p>
          <h2 className="text-2xl font-black tracking-tight text-brand-900">Product Prices</h2>
          <p className="text-sm text-slate-500">Set the current MRP, PTR and PTS for each product. MRs see these values auto-filled when they add a product during a retailer visit.</p>
        </div>

        <PageHelp
          purpose="Product Price is the reference price list -- it feeds the auto-fill on Retailer Visit product rows and the price snapshot captured on Orders. It never rewrites history."
          workflow={[
            "Select a product to see its price history",
            "Setting a new price automatically end-dates the previous default and preserves it in history",
            "Orders and Visit rows already submitted keep their own snapshotted price and are never changed retroactively",
          ]}
          nextStep="Once a product has an active price, it auto-fills on the Retailer Visit's Product Observation step."
        />

        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-3">
            <label className="block text-sm md:col-span-3">
              <span className="text-xs text-slate-500">Product</span>
              <select
                value={productId}
                onChange={(event) => {
                  setProductId(event.target.value);
                  setEditingPriceId(null);
                  setForm(EMPTY_FORM);
                }}
              >
                <option value="">Select a product...</option>
                {productList.map((product) => (
                  <option key={product.id} value={product.id}>{product.name}</option>
                ))}
              </select>
            </label>
          </div>

          {productId && (
            <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-4">
              <label className="block text-sm">
                <span className="text-xs text-slate-500">Price List Name</span>
                <input value={form.price_list_name} onChange={(event) => setForm((prev) => ({ ...prev, price_list_name: event.target.value }))} placeholder="Standard" />
              </label>
              <label className="block text-sm">
                <span className="text-xs text-slate-500">MRP</span>
                <input type="number" step="0.01" value={form.mrp} onChange={(event) => setForm((prev) => ({ ...prev, mrp: event.target.value }))} />
              </label>
              <label className="block text-sm">
                <span className="text-xs text-slate-500">PTR</span>
                <input type="number" step="0.01" value={form.ptr} onChange={(event) => setForm((prev) => ({ ...prev, ptr: event.target.value }))} />
              </label>
              <label className="block text-sm">
                <span className="text-xs text-slate-500">PTS</span>
                <input type="number" step="0.01" value={form.pts} onChange={(event) => setForm((prev) => ({ ...prev, pts: event.target.value }))} />
              </label>
              <label className="block text-sm">
                <span className="text-xs text-slate-500">Distributor Price</span>
                <input type="number" step="0.01" value={form.distributor_price} onChange={(event) => setForm((prev) => ({ ...prev, distributor_price: event.target.value }))} />
              </label>
              <label className="block text-sm">
                <span className="text-xs text-slate-500">Retailer Price</span>
                <input type="number" step="0.01" value={form.retailer_price} onChange={(event) => setForm((prev) => ({ ...prev, retailer_price: event.target.value }))} />
              </label>
              <label className="block text-sm">
                <span className="text-xs text-slate-500">Tax %</span>
                <input type="number" step="0.01" value={form.tax_percent} onChange={(event) => setForm((prev) => ({ ...prev, tax_percent: event.target.value }))} />
              </label>
              <label className="block text-sm">
                <span className="text-xs text-slate-500">Effective From</span>
                <input type="date" value={form.effective_from} onChange={(event) => setForm((prev) => ({ ...prev, effective_from: event.target.value }))} />
              </label>
              <div className="flex flex-wrap items-end gap-2 md:col-span-4">
                <Button type="button" disabled={create.isPending || update.isPending} onClick={submit}>
                  {editingPriceId ? <Pencil size={15} /> : <Plus size={15} />}{" "}
                  {editingPriceId
                    ? update.isPending
                      ? "Updating..."
                      : `Update Price for ${selectedProduct?.name ?? "Product"}`
                    : create.isPending
                      ? "Saving..."
                      : `Set Price for ${selectedProduct?.name ?? "Product"}`}
                </Button>
                {editingPriceId && (
                  <Button type="button" variant="secondary" onClick={cancelEdit}>
                    <X size={15} /> Cancel Edit
                  </Button>
                )}
              </div>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          {!productId ? (
            <div className="p-8 text-center text-sm text-slate-500">Select a product above to view its price history.</div>
          ) : prices.isLoading ? (
            <div className="p-6 text-sm text-slate-500">Loading price history...</div>
          ) : !prices.data?.items.length ? (
            <div className="p-8 text-center text-sm text-slate-500">No prices have been set for this product yet. Use the form above to set the first one.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-sm">
                <thead className="bg-white text-left text-xs uppercase tracking-wide text-slate-400 shadow-sm">
                  <tr>
                    <th className="p-4">Price List</th>
                    <th className="p-4">MRP</th>
                    <th className="p-4">PTR</th>
                    <th className="p-4">PTS</th>
                    <th className="p-4">Tax %</th>
                    <th className="p-4">Effective From</th>
                    <th className="p-4">Effective To</th>
                    <th className="p-4">Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {prices.data.items.map((price) => (
                    <tr key={price.id} className="border-t border-slate-100">
                      <td className="p-4 font-bold text-slate-800">{price.price_list_name ?? "-"}</td>
                      <td className="p-4 text-slate-600">{money(price.mrp)}</td>
                      <td className="p-4 text-slate-600">{money(price.ptr)}</td>
                      <td className="p-4 text-slate-600">{money(price.pts)}</td>
                      <td className="p-4 text-slate-600">{price.tax_percent ?? "-"}</td>
                      <td className="p-4 text-slate-600">{formatDate(price.effective_from)}</td>
                      <td className="p-4 text-slate-600">{formatDate(price.effective_to)}</td>
                      <td className="p-4">
                        <div className="flex flex-wrap gap-1.5">
                          {price.is_default && <Badge tone="blue">Current Default</Badge>}
                          <Badge tone={price.is_active ? "green" : "slate"}>{price.is_active ? "Active" : "Inactive"}</Badge>
                        </div>
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button type="button" variant="ghost" onClick={() => startEdit(price)}>
                            <Pencil size={14} /> Edit
                          </Button>
                          {price.is_active && (
                            <Button
                              type="button"
                              variant="ghost"
                              className="text-rose-600 hover:bg-rose-50"
                              disabled={deactivate.isPending}
                              onClick={() => deactivate.mutate(price.id)}
                            >
                              Deactivate
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}

export default function ProductPricesPage() {
  return (
    <Suspense fallback={<AppShell><Card className="p-6 text-sm text-slate-500">Loading product prices...</Card></AppShell>}>
      <ProductPricesPageContent />
    </Suspense>
  );
}
