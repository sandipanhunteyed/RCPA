"use client";

import { MonitorSmartphone, Smartphone } from "lucide-react";
import { useMemo, useState } from "react";
import { DynamicSurveyForm } from "@/components/survey/DynamicSurveyForm";
import { Button } from "@/components/ui/button";
import { groupTemplateFields, sortTemplateFields } from "@/lib/templatePresentation";
import type { TemplateField } from "@/types/template";

export function TemplatePreview({ fields }: { fields: TemplateField[] }) {
  const [mode, setMode] = useState<"mobile" | "desktop">("desktop");
  const activeFields = useMemo(() => sortTemplateFields(fields.filter((field) => field.is_active)), [fields]);
  const requiredCount = activeFields.filter((field) => field.required).length;
  const sections = Object.keys(groupTemplateFields(activeFields)).length;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="section-title">Live Preview</h2>
          <p className="muted-copy">Matches the web survey form layout, ordering, and active-field visibility.</p>
        </div>
        <div className="flex rounded-xl bg-slate-100 p-1">
          <Button variant={mode === "mobile" ? "primary" : "ghost"} className="px-3" onClick={() => setMode("mobile")}><Smartphone size={15} /> Mobile</Button>
          <Button variant={mode === "desktop" ? "primary" : "ghost"} className="px-3" onClick={() => setMode("desktop")}><MonitorSmartphone size={15} /> Desktop</Button>
        </div>
      </div>
      <div className="mb-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <p className="text-sm font-bold text-slate-700">{activeFields.length} active fields across {sections} sections. Required fields: {requiredCount}.</p>
      </div>
      <div className={mode === "mobile" ? "mx-auto max-w-[430px] rounded-[2rem] border-8 border-slate-900 bg-slate-100 p-3 shadow-soft" : "rounded-2xl border border-white/70 bg-slate-100 p-4 shadow-soft"}>
        <DynamicSurveyForm fields={fields} locked onSave={async () => undefined} />
      </div>
    </div>
  );
}
