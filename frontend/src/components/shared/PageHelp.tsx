"use client";

import { useState } from "react";
import { ChevronDown, HelpCircle } from "lucide-react";
import { Card } from "@/components/ui/card";

/** Lightweight onboarding (Part 11): every important page explains Purpose, Workflow, and Next
 * Step without a heavyweight guided-tour library. Starts collapsed so it never gets in the way
 * of users who already know the page. */
export function PageHelp({ purpose, workflow, nextStep }: { purpose: string; workflow: string[]; nextStep: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="border-brand-100 bg-brand-50/40 p-3">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span className="flex items-center gap-2 text-sm font-bold text-brand-800">
          <HelpCircle size={16} aria-hidden="true" /> What is this page?
        </span>
        <ChevronDown size={16} className={`text-brand-500 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="mt-3 space-y-2 text-sm text-slate-700">
          <p>
            <span className="font-bold">Purpose: </span>
            {purpose}
          </p>
          <div>
            <span className="font-bold">Workflow:</span>
            <ol className="mt-1 list-decimal space-y-0.5 pl-5">
              {workflow.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
          <p>
            <span className="font-bold">Next step: </span>
            {nextStep}
          </p>
        </div>
      )}
    </Card>
  );
}
