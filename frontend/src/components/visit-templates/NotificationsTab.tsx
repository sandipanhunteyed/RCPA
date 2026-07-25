"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { updateVisitTemplate } from "@/lib/visitTemplateApi";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

export function NotificationsTab({ template }: { template: VisitTemplateDetail }) {
  const qc = useQueryClient();
  const [notifyManagerSubmit, setNotifyManagerSubmit] = useState(template.notify_manager_submit);
  const [notifyAdminSubmit, setNotifyAdminSubmit] = useState(template.notify_admin_submit);
  const [notifyMrApproval, setNotifyMrApproval] = useState(template.notify_mr_approval);

  const save = useMutation({
    mutationFn: () => updateVisitTemplate(template.id, { notify_manager_submit: notifyManagerSubmit, notify_admin_submit: notifyAdminSubmit, notify_mr_approval: notifyMrApproval }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-visit-template-detail", template.id] });
      qc.invalidateQueries({ queryKey: ["default-visit-template"] });
      toast({ title: "Notification rules saved", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save notification rules", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Uses the app&apos;s existing notification system -- nothing new is sent here beyond what the platform already delivers on these events.</p>

      <div>
        <p className="text-xs font-black uppercase tracking-wide text-slate-400">On Visit Submit</p>
        <div className="mt-2 space-y-2">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={notifyManagerSubmit} onChange={(event) => setNotifyManagerSubmit(event.target.checked)} />
            Notify the MR&apos;s Manager
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={notifyAdminSubmit} onChange={(event) => setNotifyAdminSubmit(event.target.checked)} />
            Notify Admins
          </label>
        </div>
      </div>

      <div>
        <p className="text-xs font-black uppercase tracking-wide text-slate-400">On Review</p>
        <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={notifyMrApproval} onChange={(event) => setNotifyMrApproval(event.target.checked)} />
          Notify the MR once their visit is reviewed / approved
        </label>
      </div>

      <Button type="button" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "Saving..." : "Save Notifications"}
      </Button>
    </div>
  );
}
