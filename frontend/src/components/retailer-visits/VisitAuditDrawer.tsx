"use client";

import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { fetchVisitAudit } from "@/lib/retailerVisitApi";

function formatAction(action: string) {
  return action.replace("retailer_visit.", "").replace("retailer_visit_", "").replaceAll("_", " ").replace(/^\w/, (char) => char.toUpperCase());
}

export function VisitAuditDrawer({ visitId, open, onClose }: { visitId: string; open: boolean; onClose: () => void }) {
  const audit = useQuery({ queryKey: ["visit-audit", visitId], queryFn: () => fetchVisitAudit(visitId), enabled: open });

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/35">
      <div className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-soft">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black text-brand-900">Audit History</h2>
          <button type="button" onClick={onClose} aria-label="Close audit history" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>

        {audit.isLoading && <p className="mt-4 text-sm text-slate-500">Loading audit history...</p>}
        {audit.isError && <p className="mt-4 text-sm text-rose-600">Could not load audit history.</p>}

        <ul className="mt-4 space-y-3">
          {audit.data?.items.map((item) => (
            <li key={item.id}>
              <Card className="p-3">
                <p className="font-bold text-slate-800">{formatAction(item.action)}</p>
                <p className="text-xs text-slate-400">{new Date(item.created_at).toLocaleString()}</p>
                {item.after && (
                  <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{JSON.stringify(item.after, null, 2)}</pre>
                )}
              </Card>
            </li>
          ))}
        </ul>
        {!audit.isLoading && !audit.data?.items.length && <p className="mt-4 text-sm text-slate-500">No audit entries recorded yet.</p>}
      </div>
    </div>
  );
}
