"use client";

import { MonitorSmartphone, Smartphone } from "lucide-react";
import { useState } from "react";
import { DynamicSurveyForm } from "@/components/survey/DynamicSurveyForm";
import { Button } from "@/components/ui/button";
import type { TemplateField } from "@/types/template";

export function TemplatePreview({ fields }: { fields: TemplateField[] }) {
  const [mode, setMode] = useState<"mobile" | "desktop">("mobile");
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div><h2 className="section-title">Live Preview</h2><p className="muted-copy">Preview exactly how field staff will experience this template.</p></div>
        <div className="flex rounded-xl bg-slate-100 p-1"><Button variant={mode === "mobile" ? "primary" : "ghost"} className="px-3" onClick={() => setMode("mobile")}><Smartphone size={15} /> Mobile</Button><Button variant={mode === "desktop" ? "primary" : "ghost"} className="px-3" onClick={() => setMode("desktop")}><MonitorSmartphone size={15} /> Desktop</Button></div>
      </div>
      <div className={mode === "mobile" ? "mx-auto max-w-[430px] rounded-[2rem] border-8 border-slate-900 bg-slate-100 p-3 shadow-soft" : "rounded-2xl border border-white/70 bg-slate-100 p-4 shadow-soft"}>
        <DynamicSurveyForm fields={fields} locked onSave={async () => undefined} />
      </div>
    </div>
  );
}
