"use client";

import { Button } from "@/components/ui/button";
import type { MasterRecord } from "@/types/master";

export function MasterEditDrawer({ open, record, onClose, onSave }: { open: boolean; record?: MasterRecord; onClose: () => void; onSave: (values: Partial<MasterRecord>) => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 bg-slate-900/30">
      <aside className="ml-auto h-full w-full max-w-md bg-white p-5 shadow-soft">
        <h2 className="text-xl font-bold text-brand-900">{record ? "Edit Master" : "Add Master"}</h2>
        <form className="mt-5 space-y-4" onSubmit={(event) => { event.preventDefault(); const fd = new FormData(event.currentTarget); onSave({ name: String(fd.get("name")), is_active: fd.get("is_active") === "on" }); }}>
          <div><label>Name</label><input name="name" defaultValue={record?.name ?? ""} required /></div>
          <label className="flex items-center gap-2 text-sm normal-case tracking-normal"><input type="checkbox" name="is_active" defaultChecked={record?.is_active ?? true} className="size-4" /> Active</label>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button>Save</Button></div>
        </form>
      </aside>
    </div>
  );
}
