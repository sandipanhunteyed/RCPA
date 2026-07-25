"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { setVisitTemplateActiveProducts } from "@/lib/visitTemplateApi";
import { useProducts } from "@/lib/visitMasterOptions";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

/** Unchanged behavior from the prior single-purpose Visit Templates page -- just relocated
 * into its own tab now that the page manages the full template instead of only this. */
export function ActiveProductsTab({ template }: { template: VisitTemplateDetail }) {
  const qc = useQueryClient();
  const products = useProducts();
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(template.active_products.map((item) => item.product_id));

  useEffect(() => {
    setSelectedProductIds(template.active_products.map((item) => item.product_id));
  }, [template.active_products]);

  const saveProducts = useMutation({
    mutationFn: () => setVisitTemplateActiveProducts(template.id, selectedProductIds),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", template.id] });
      qc.invalidateQueries({ queryKey: ["default-visit-template"] });
      toast({ title: "Active products saved", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save active products", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  function toggleProduct(productId: string) {
    setSelectedProductIds((current) => (current.includes(productId) ? current.filter((id) => id !== productId) : [...current, productId]));
  }

  return (
    <div>
      <p className="text-xs font-black uppercase tracking-wide text-slate-400">Active Products</p>
      <p className="mt-1 text-sm text-slate-500">Field staff can only log Product Observations for products checked here.</p>
      {!products.data?.length ? (
        <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">No products exist yet. Add products from Masters before assigning active products.</p>
      ) : (
        <div className="mt-3 grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2">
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
  );
}
