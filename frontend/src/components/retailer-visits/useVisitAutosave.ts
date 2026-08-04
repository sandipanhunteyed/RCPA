"use client";

import { useEffect, useRef, useState } from "react";
import { updateRetailerVisit } from "@/lib/retailerVisitApi";
import type { RetailerVisitDetail } from "@/types/retailerVisit";

export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

type VisitDraft = {
  visit_date: string;
  contact_person: string;
  visit_purpose: string;
  remarks: string;
  custom_values: Record<string, unknown>;
};

function draftFromVisit(visit: RetailerVisitDetail): VisitDraft {
  return {
    visit_date: visit.visit_date ?? "",
    contact_person: visit.contact_person ?? "",
    visit_purpose: visit.visit_purpose ?? "",
    remarks: visit.remarks ?? "",
    custom_values: { ...(visit.custom_values ?? {}) },
  };
}

/** Debounced visit-level autosave through PATCH /retailer-visits/{id}. This is the single
 * source of truth writer for visit_date/contact_person/visit_purpose/remarks/custom_values --
 * both VisitContextSection and VisitOutcomeSection share it rather than each owning a
 * divergent local copy. */
export function useVisitAutosave(visit: RetailerVisitDetail, readOnly: boolean, onSaved: (visit: RetailerVisitDetail) => void) {
  const [draft, setDraft] = useState<VisitDraft>(() => draftFromVisit(visit));
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastSyncedRef = useRef(visit.updated_at);

  useEffect(() => {
    if (visit.updated_at !== lastSyncedRef.current) {
      lastSyncedRef.current = visit.updated_at;
      setDraft(draftFromVisit(visit));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit.updated_at]);

  useEffect(() => () => { if (timeoutRef.current) clearTimeout(timeoutRef.current); }, []);

  async function save(next: VisitDraft) {
    if (readOnly || !next.visit_date) return;
    setStatus("saving");
    try {
      const updated = await updateRetailerVisit(visit.id, next);
      lastSyncedRef.current = updated.updated_at;
      setStatus("saved");
      onSaved(updated);
    } catch {
      setStatus("error");
    }
  }

  function scheduleSave(next: VisitDraft) {
    if (readOnly) return;
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => save(next), 800);
  }

  function setField<K extends keyof VisitDraft>(key: K, value: VisitDraft[K]) {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      scheduleSave(next);
      return next;
    });
  }

  function setCustomValue(key: string, value: unknown) {
    setDraft((prev) => {
      const next = { ...prev, custom_values: { ...prev.custom_values, [key]: value } };
      scheduleSave(next);
      return next;
    });
  }

  function retry() {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    save(draft);
  }

  return { draft, setField, setCustomValue, status, retry };
}
