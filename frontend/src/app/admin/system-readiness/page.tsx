"use client";

import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageHelp } from "@/components/shared/PageHelp";
import { LoadingState } from "@/components/shared/LoadingState";
import { ReadinessChecklist } from "@/components/shared/ReadinessChecklist";
import { useSystemReadiness } from "@/lib/systemReadiness";

export default function SystemReadinessPage() {
  const readiness = useSystemReadiness();

  return (
    <AppShell>
      <div className="space-y-5">
        <PageHeader
          title="System Readiness"
          description="A single place to confirm the system is ready for field use before Medical Representatives start creating Retailer Visits."
          meta={<p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Configuration</p>}
          actions={
            !readiness.isLoading ? (
              <Badge tone={readiness.overallReady ? "green" : "red"}>{readiness.overallReady ? "System Ready" : "Setup Incomplete"}</Badge>
            ) : undefined
          }
        />

        <PageHelp
          purpose="Confirms every prerequisite Retailer Visits depends on is in place: a default Visit Template with active products, and master data (Territories, Retailers, Doctors, Competitors, etc.)."
          workflow={["Review each check below", "Fix anything marked Missing or Not Configured using its Configure link", "Warnings are optional but recommended before go-live"]}
          nextStep={readiness.overallReady ? "Everything required is in place -- field users can create Retailer Visits." : "Resolve the Missing / Not Configured items below, starting with the Default Visit Template."}
        />

        {readiness.isLoading ? (
          <Card className="p-6"><LoadingState rows={4} /></Card>
        ) : (
          <Card className="p-5">
            <ReadinessChecklist items={readiness.items} />
          </Card>
        )}

        {!readiness.isLoading && readiness.blockingIssues.length > 0 && (
          <Card className="border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            <p className="font-bold">Retailer Visit creation is currently blocked</p>
            <p className="mt-1">Field users cannot create visits until these are resolved: {readiness.blockingIssues.map((item) => item.label).join(", ")}.</p>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
