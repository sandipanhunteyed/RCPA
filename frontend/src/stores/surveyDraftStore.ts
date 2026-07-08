"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

type DraftState = {
  drafts: Record<string, Record<string, unknown>>;
  setDraft: (key: string, value: Record<string, unknown>) => void;
  clearDraft: (key: string) => void;
};

export const useSurveyDraftStore = create<DraftState>()(
  persist(
    (set) => ({
      drafts: {},
      setDraft: (key, value) => set((state) => ({ drafts: { ...state.drafts, [key]: value } })),
      clearDraft: (key) => set((state) => {
        const drafts = { ...state.drafts };
        delete drafts[key];
        return { drafts };
      })
    }),
    { name: "rcpa-survey-drafts" }
  )
);
