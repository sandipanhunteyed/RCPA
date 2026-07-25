import { api, pageUrl } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import type { Page } from "@/types/master";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

const BASE = "/visit-templates";

type VisitTemplateSummary = { id: string; is_default: boolean; is_active: boolean };

export function fetchVisitTemplateDetail(id: string) {
  return api<VisitTemplateDetail>(`${BASE}/${id}`);
}

/** The Retailer Visit workspace always renders against the company's single active default
 * template (Phase 4). Returns null when none exists so the UI can show a configuration error
 * instead of inventing a frontend-only template. */
export async function fetchDefaultVisitTemplate(): Promise<VisitTemplateDetail | null> {
  const list = await api<Page<VisitTemplateSummary>>(pageUrl(BASE, { size: 100 }));
  const items = normalizeApiList<VisitTemplateSummary>(list);
  const active = items.find((item) => item.is_default && item.is_active);
  if (!active) return null;
  return fetchVisitTemplateDetail(active.id);
}

export type VisitTemplateListItem = { id: string; name: string; is_default: boolean; is_active: boolean; updated_at: string };

export async function listVisitTemplates() {
  const list = await api<Page<VisitTemplateListItem>>(pageUrl(BASE, { size: 100 }));
  return normalizeApiList<VisitTemplateListItem>(list);
}

/** Admin-only: create a new Visit Template. Sections auto-seed server-side (Phase 4 behavior,
 * unchanged) -- this just calls the existing endpoint, it never invents sections client-side. */
export function createVisitTemplate(name: string) {
  return api<VisitTemplateDetail>(BASE, { method: "POST", body: JSON.stringify({ name }) });
}

/** Admin-only: makes this template the company's single default + active template, reusing the
 * existing activate endpoint (which already handles clearing any other default). */
export function activateVisitTemplate(id: string) {
  return api<VisitTemplateDetail>(`${BASE}/${id}/activate`, { method: "POST" });
}

export function setVisitTemplateActiveProducts(id: string, productIds: string[]) {
  return api<VisitTemplateDetail>(`${BASE}/${id}/active-products`, { method: "PUT", body: JSON.stringify({ product_ids: productIds }) });
}
