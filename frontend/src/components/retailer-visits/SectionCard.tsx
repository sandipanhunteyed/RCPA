"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { VisitTemplateSection } from "@/types/visitTemplate";

export function SectionCard({ section, children }: { section: VisitTemplateSection; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  const collapsible = section.is_collapsible;

  return (
    <Card id={`visit-section-${section.section_key}`} className="scroll-mt-24 p-4">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 text-left disabled:cursor-default"
        onClick={() => collapsible && setOpen((value) => !value)}
        aria-expanded={open}
        disabled={!collapsible}
      >
        <div>
          <h3 className="text-base font-black text-brand-900">{section.label}</h3>
          {section.description && <p className="text-sm text-slate-500">{section.description}</p>}
        </div>
        {collapsible && <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />}
      </button>
      {open && <div className="mt-4">{children}</div>}
    </Card>
  );
}
