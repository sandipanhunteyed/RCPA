import { Badge } from "@/components/ui/badge";

/** Marks a page as belonging to the legacy Survey Entry module -- kept fully separate and
 * working alongside the unified Retailer Visit workflow, never merged into it. */
export function LegacyBadge() {
  return (
    <span title="This module is kept separate from the unified Retailer Visit workflow.">
      <Badge tone="amber">Legacy / Custom Survey</Badge>
    </span>
  );
}
