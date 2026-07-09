import { Download, Plus, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";

export function StickySurveyActions({ onAdd, onSubmit, onExport, canSubmit, onClear }: { onAdd: () => void; onSubmit?: () => void; onExport?: () => void; canSubmit?: boolean; onClear?: () => void }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/70 bg-white/95 p-3 shadow-soft backdrop-blur-xl md:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-[1fr_auto_auto] gap-2">
        <Button className="min-h-12 flex-1" onClick={onAdd}><Plus size={17} /> Add Entry</Button>
        {onClear && <Button variant="secondary" className="min-h-12 px-3" onClick={onClear}><RotateCcw size={17} /></Button>}
        {onExport && <Button variant="secondary" className="min-h-12 px-3" onClick={onExport}><Download size={17} /></Button>}
        {onSubmit && <Button variant="secondary" disabled={!canSubmit} onClick={onSubmit}><Send size={16} /> Submit</Button>}
      </div>
    </div>
  );
}
