"use client";

import { Check } from "lucide-react";

export type StepperStep = { key: string; label: string };

/** Generic horizontal step progress indicator, reused by any multi-step wizard (Visit Template
 * builder, Create User wizard, ...) instead of each wizard hand-rolling its own progress UI. */
export function Stepper({
  steps,
  activeIndex,
  completedKeys,
  onStepClick,
  allowJumpToAny = false,
}: {
  steps: StepperStep[];
  activeIndex: number;
  completedKeys: Set<string>;
  onStepClick?: (index: number) => void;
  /** Strict wizards (Create User) only let you revisit a step you've already completed or
   * the active one. Editing tools over already-populated data (Visit Template builder) are
   * not a linear form, so every step should stay reachable directly. */
  allowJumpToAny?: boolean;
}) {
  return (
    <ol className="flex flex-wrap items-center gap-1 overflow-x-auto" aria-label="Progress">
      {steps.map((step, index) => {
        const isActive = index === activeIndex;
        const isDone = completedKeys.has(step.key);
        const clickable = Boolean(onStepClick) && (allowJumpToAny || isDone || isActive);
        return (
          <li key={step.key} className="flex items-center">
            <button
              type="button"
              disabled={!clickable}
              onClick={() => clickable && onStepClick?.(index)}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold transition ${
                isActive ? "bg-brand-600 text-white shadow-soft" : isDone ? "bg-emerald-50 text-emerald-700" : "bg-slate-50 text-slate-500"
              } ${clickable ? "cursor-pointer" : "cursor-default"}`}
            >
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${isActive ? "bg-white/20" : isDone ? "bg-emerald-100" : "bg-white"}`}>
                {isDone && !isActive ? <Check size={12} /> : index + 1}
              </span>
              <span className="whitespace-nowrap">{step.label}</span>
            </button>
            {index < steps.length - 1 && <span className="mx-1 h-px w-4 shrink-0 bg-slate-200" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}
