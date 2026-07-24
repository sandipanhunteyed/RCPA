import { Paperclip } from "lucide-react";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

export function AttachmentsSection({ template }: { template: VisitTemplateDetail }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">
      <Paperclip size={18} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
      <div>
        <p className="font-bold text-slate-700">Attachments are not available yet</p>
        <p className="mt-1">
          This template enables attachments{template.photo_required ? " and marks a photo as required" : ""}, but upload capability is not part of this phase. It will be added in a later phase.
        </p>
      </div>
    </div>
  );
}
