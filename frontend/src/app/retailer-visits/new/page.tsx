"use client";

import { AppShell } from "@/components/layout/AppShell";
import { CreateVisitForm } from "@/components/retailer-visits/CreateVisitForm";

export default function NewRetailerVisitPage() {
  return (
    <AppShell>
      <div className="mb-5">
        <p className="text-xs font-black uppercase tracking-wide text-slate-400">Step 1 of 2</p>
        <h1 className="mt-1 text-2xl font-black tracking-tight text-brand-900">Set Visit Context</h1>
        <p className="muted-copy">
          Select the Territory, Beat and Retailer first. After creating the visit, you will continue to GPS check-in, product observations, competitor
          observations, doctor references, prescriptions and visit outcome.
        </p>
      </div>
      <CreateVisitForm />
    </AppShell>
  );
}
