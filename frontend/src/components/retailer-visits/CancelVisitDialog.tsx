"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CancelVisitDialog({ open, submitting, onCancel, onConfirm }: { open: boolean; submitting: boolean; onCancel: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4" role="dialog" aria-modal="true" aria-labelledby="cancel-visit-title">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 shadow-soft">
        <h2 id="cancel-visit-title" className="text-lg font-bold text-brand-900">
          Cancel this visit?
        </h2>
        <p className="mt-2 text-sm text-slate-500">All entered data is preserved and remains visible in visit history. This action locks the visit for editing.</p>
        <label className="mt-3 block text-sm" htmlFor="cancel-reason">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Reason</span>
          <textarea id="cancel-reason" className="mt-1 min-h-20 w-full" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why is this visit being cancelled?" />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Back
          </Button>
          <Button variant="danger" disabled={!reason.trim() || submitting} onClick={() => onConfirm(reason.trim())}>
            {submitting ? "Cancelling..." : "Cancel Visit"}
          </Button>
        </div>
      </div>
    </div>
  );
}
