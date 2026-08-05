"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { CreateVisitForm } from "@/components/retailer-visits/CreateVisitForm";
import { ReadinessChecklist } from "@/components/shared/ReadinessChecklist";
import { useCanCreateVisit } from "@/lib/systemReadiness";

function NewRetailerVisitPageContent() {
  const { isLoading, canCreate, blockingIssues } = useCanCreateVisit();
  const searchParams = useSearchParams();
  const retailerId = searchParams.get("retailer_id") ?? undefined;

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

      {isLoading ? (
        <Card className="p-6 text-sm text-slate-500">Checking that the system is ready for a new visit...</Card>
      ) : !canCreate ? (
        <Card className="space-y-4 border-rose-200 bg-rose-50 p-6">
          <div className="flex items-center gap-2 text-rose-700">
            <AlertTriangle size={18} aria-hidden="true" />
            <h2 className="text-lg font-black">Retailer Visits cannot be created yet</h2>
          </div>
          <p className="text-sm text-rose-700">
            Required configuration is missing, so a new visit would not have a valid workflow to follow. Ask an administrator to resolve the items below.
          </p>
          <ReadinessChecklist items={blockingIssues} />
        </Card>
      ) : (
        <CreateVisitForm defaultRetailerId={retailerId} />
      )}
    </AppShell>
  );
}

export default function NewRetailerVisitPage() {
  return (
    <Suspense fallback={<AppShell><Card className="p-6 text-sm text-slate-500">Loading...</Card></AppShell>}>
      <NewRetailerVisitPageContent />
    </Suspense>
  );
}
