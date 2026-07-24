import { AlertCircle, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AutosaveStatus } from "@/components/retailer-visits/useVisitAutosave";

export function AutosaveIndicator({ status, onRetry }: { status: AutosaveStatus; onRetry: () => void }) {
  if (status === "idle") return null;
  if (status === "saving") return <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-400"><Loader2 className="animate-spin" size={13} /> Saving...</span>;
  if (status === "error")
    return (
      <span className="inline-flex items-center gap-2 text-xs font-bold text-rose-600">
        <AlertCircle size={13} /> Save failed
        <Button type="button" variant="ghost" className="h-6 px-2 text-xs" onClick={onRetry}>
          Retry
        </Button>
      </span>
    );
  return <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600"><Check size={13} /> Saved</span>;
}
