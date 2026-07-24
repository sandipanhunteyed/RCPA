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
