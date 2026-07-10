"use client";

import { useMemo, useState } from "react";
import { ChevronDown, MapPin, UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { SurveyEntry } from "@/types/survey";

function pretty(key: string) {
  return key.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function tone(status: SurveyEntry["status"]) {
  if (status === "submitted") return "blue" as const;
  if (status === "archived") return "slate" as const;
  return "amber" as const;
}

export function SurveyEntryCard({ entry }: { entry: SurveyEntry }) {
  const [open, setOpen] = useState(false);
  const summary = useMemo(() => {
    const find = (keys: string[]) => entry.values.find((value) => keys.some((key) => value.field_key.includes(key)));
    const text = (field?: SurveyEntry["values"][number]) => field?.value_text ?? field?.value_number ?? "-";
    return { retail: text(find(["retail"])), area: text(find(["area", "territory"])), doctor: text(find(["doctor", "dr"])) };
  }, [entry.values]);
  return (
    <Card className="overflow-hidden rounded-xl border-slate-200 bg-white shadow-sm transition hover:border-brand-100">
      <button className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left" onClick={() => setOpen(!open)}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><p className="truncate text-sm font-black text-brand-900">{summary.retail}</p><Badge tone={tone(entry.status)}>{entry.status}</Badge></div>
          <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1"><MapPin size={12} /> {summary.area}</span>
            <span className="inline-flex items-center gap-1"><UserCheck size={12} /> {summary.doctor}</span>
            <span>{entry.values.length} fields</span>
          </div>
        </div>
        <ChevronDown className={`shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} size={16} />
      </button>
      {open && (
        <div className="border-t border-slate-100 bg-slate-50/70 px-3 py-3">
          <dl className="grid gap-2 text-sm md:grid-cols-2">
            {entry.values.map((value) => <div key={value.field_key} className="rounded-lg border border-slate-100 bg-white px-2.5 py-2"><dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{pretty(value.field_key)}</dt><dd className="mt-1 text-sm font-bold text-slate-800">{value.value_text ?? value.value_number ?? "-"}</dd></div>)}
          </dl>
        </div>
      )}
    </Card>
  );
}
