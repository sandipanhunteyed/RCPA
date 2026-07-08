"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { SurveyEntry } from "@/types/survey";

export function SurveyEntryCard({ entry }: { entry: SurveyEntry }) {
  const [open, setOpen] = useState(false);
  const tone = entry.status === "approved" ? "green" : entry.status === "rejected" ? "red" : entry.status === "submitted" ? "blue" : "amber";
  return (
    <Card className="p-4">
      <button className="flex w-full items-center justify-between text-left" onClick={() => setOpen(!open)}>
        <div>
          <p className="font-bold text-brand-900">Entry #{entry.id.slice(0, 8)}</p>
          <p className="text-xs text-slate-500">{entry.values.length} fields captured</p>
        </div>
        <div className="flex items-center gap-2"><Badge tone={tone}>{entry.status}</Badge><ChevronDown size={16} /></div>
      </button>
      {open && <dl className="mt-4 grid gap-2 text-sm">{entry.values.map((value) => <div key={value.field_key} className="flex justify-between gap-3 border-t border-slate-100 pt-2"><dt className="text-slate-500">{value.field_key}</dt><dd className="font-medium">{value.value_text ?? value.value_number ?? ""}</dd></div>)}</dl>}
    </Card>
  );
}
