"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";

type ChildApi<TRow> = {
  create: (visitId: string, payload: Record<string, unknown>) => Promise<TRow>;
  update: (visitId: string, rowId: string, payload: Record<string, unknown>) => Promise<TRow>;
  remove: (visitId: string, rowId: string) => Promise<{ ok: boolean }>;
};

/** Shared mutation wiring for all four visit child resources -- reused instead of duplicating
 * fetch/invalidate/toast logic per section. Invalidating the parent visit query is the single
 * source of truth refresh; there is no separate browser-only row store to reconcile. */
export function useChildRowMutations<TRow>(visitId: string, childApi: ChildApi<TRow>) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["retailer-visit", visitId] });

  const create = useMutation({
    mutationFn: (payload: Record<string, unknown>) => childApi.create(visitId, payload),
    onSuccess: () => invalidate(),
    onError: (error: unknown) => toast({ title: "Could not add row", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const update = useMutation({
    mutationFn: ({ rowId, payload }: { rowId: string; payload: Record<string, unknown> }) => childApi.update(visitId, rowId, payload),
    onSuccess: () => invalidate(),
    onError: (error: unknown) => toast({ title: "Could not save row", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  const remove = useMutation({
    mutationFn: (rowId: string) => childApi.remove(visitId, rowId),
    onSuccess: () => {
      invalidate();
      toast({ title: "Row removed", tone: "success" });
    },
    onError: (error: unknown) => toast({ title: "Could not remove row", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  return { create, update, remove };
}
