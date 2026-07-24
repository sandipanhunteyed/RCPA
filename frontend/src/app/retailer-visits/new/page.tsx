"use client";

import { AppShell } from "@/components/layout/AppShell";
import { CreateVisitForm } from "@/components/retailer-visits/CreateVisitForm";

export default function NewRetailerVisitPage() {
  return (
    <AppShell>
      <div className="mb-5">
        <p className="text-xs font-black uppercase tracking-wide text-slate-400">Retailer Visits</p>
        <h1 className="mt-1 text-2xl font-black tracking-tight text-brand-900">Start a Retailer Visit</h1>
        <p className="muted-copy">Choose the retailer context for this visit. A draft is created immediately and you will be taken to the visit workspace.</p>
      </div>
      <CreateVisitForm />
    </AppShell>
  );
}
