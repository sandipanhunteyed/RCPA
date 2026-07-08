import { Download, Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";

export function StickySurveyActions({ onAdd, onSubmit, onExport, canSubmit }: { onAdd: () => void; onSubmit?: () => void; onExport?: () => void; canSubmit?: boolean }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-lg gap-2">
        <Button className="flex-1" onClick={onAdd}><Plus size={16} /> Add Entry</Button>
        {onExport && <Button variant="secondary" onClick={onExport}><Download size={16} /> Export</Button>}
        {onSubmit && <Button variant="secondary" disabled={!canSubmit} onClick={onSubmit}><Send size={16} /> Submit</Button>}
      </div>
    </div>
  );
}