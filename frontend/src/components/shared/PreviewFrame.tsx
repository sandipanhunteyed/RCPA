"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export type PreviewMode = "desktop" | "mobile";

/** Generic Desktop/Mobile preview chrome, extracted from the Survey Template Builder's
 * TemplatePreview (same segmented-toggle idiom and "phone frame" CSS), parametrized by
 * children instead of a hardcoded form renderer so any builder's preview can reuse it. */
export function PreviewFrame({ children, stats }: { children: React.ReactNode; stats?: string }) {
  const [mode, setMode] = useState<PreviewMode>("desktop");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {stats && <p className="text-xs font-bold text-slate-500">{stats}</p>}
        <div className="flex rounded-xl bg-slate-100 p-1">
          <Button type="button" variant={mode === "desktop" ? "primary" : "ghost"} onClick={() => setMode("desktop")}>
            Desktop
          </Button>
          <Button type="button" variant={mode === "mobile" ? "primary" : "ghost"} onClick={() => setMode("mobile")}>
            Mobile
          </Button>
        </div>
      </div>
      {mode === "mobile" ? (
        <div className="mx-auto max-w-[430px] rounded-[2rem] border-8 border-slate-900 bg-slate-100 p-3 shadow-soft">{children}</div>
      ) : (
        <div className="rounded-2xl border border-white/70 bg-slate-100 p-4 shadow-soft">{children}</div>
      )}
    </div>
  );
}
