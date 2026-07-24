import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SubmissionRequirement } from "@/lib/visitTemplateConfig";

export function SubmitVisitDialog({
  open,
  requirements,
  submitting,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  requirements: SubmissionRequirement[];
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  const allMet = requirements.every((item) => item.met);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/35 px-4" role="dialog" aria-modal="true" aria-labelledby="submit-visit-title">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 shadow-soft">
        <h2 id="submit-visit-title" className="text-lg font-bold text-brand-900">
          Submit this visit?
        </h2>
        <p className="mt-1 text-sm text-slate-500">Once submitted, the visit and its observations are locked from ordinary editing.</p>
        <ul className="mt-4 space-y-2 text-sm">
          {requirements.map((item) => (
            <li key={item.key} className="flex items-center gap-2">
              {item.met ? <Check size={15} className="shrink-0 text-emerald-600" aria-hidden="true" /> : <X size={15} className="shrink-0 text-rose-600" aria-hidden="true" />}
              <span className={item.met ? "text-slate-600" : "font-bold text-rose-700"}>{item.label}</span>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Back
          </Button>
          <Button onClick={onConfirm} disabled={!allMet || submitting}>
            {submitting ? "Submitting..." : "Confirm Submit"}
          </Button>
        </div>
      </div>
    </div>
  );
}
