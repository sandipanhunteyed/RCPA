import { api, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";
import type { ProductPrice, ProductPriceCreatePayload, ProductPriceUpdatePayload } from "@/types/productPrice";

const BASE = "/product-prices";

export function fetchProductPrices(params: { product_id?: string; page?: number; size?: number } = {}) {
  return api<Page<ProductPrice>>(pageUrl(BASE, params));
}

export function fetchCurrentProductPrice(productId: string) {
  return api<ProductPrice | null>(pageUrl(`${BASE}/current`, { product_id: productId }));
}

export function createProductPrice(payload: ProductPriceCreatePayload) {
  return api<ProductPrice>(BASE, { method: "POST", body: JSON.stringify(payload) });
}

export function updateProductPrice(id: string, payload: ProductPriceUpdatePayload) {
  return api<ProductPrice>(`${BASE}/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function deactivateProductPrice(id: string) {
  return api<ProductPrice>(`${BASE}/${id}/deactivate`, { method: "POST", body: JSON.stringify({}) });
}
