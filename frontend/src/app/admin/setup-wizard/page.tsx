"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageHelp } from "@/components/shared/PageHelp";
import { LoadingState } from "@/components/shared/LoadingState";
import { useSystemReadiness, type ReadinessItem } from "@/lib/systemReadiness";

type WizardStep = {
  key: string;
  label: string;
  description: string;
  href: string;
  actionLabel: string;
  done: boolean;
};

export default function SetupWizardPage() {
  const readiness = useSystemReadiness();
  const find = (key: string): ReadinessItem | undefined => readiness.items.find((item) => item.key === key);
  const isReady = (key: string) => find(key)?.status === "ready";

  const steps: WizardStep[] = [
    { key: "company", label: "Company Information & Branding", description: "Configure company name, logo, GSTIN, address, and contact details.", href: "/admin/company", actionLabel: "Manage Company", done: true },
    { key: "territories", label: "Territories", description: find("territories")?.detail ?? "", href: "/admin/masters?master=territories", actionLabel: "Configure Territories", done: isReady("territories") },
    { key: "beats", label: "Beats", description: find("beats")?.detail ?? "", href: "/admin/masters?master=beats", actionLabel: "Configure Beats", done: isReady("beats") },
    { key: "retailers", label: "Retailers", description: find("retailers")?.detail ?? "", href: "/admin/masters?master=retailers", actionLabel: "Configure Retailers", done: isReady("retailers") },
    { key: "doctors", label: "Doctors & Chambers", description: find("doctors")?.detail ?? "", href: "/doctors", actionLabel: "Manage Doctors", done: isReady("doctors") },
    { key: "products", label: "Products", description: find("products")?.detail ?? "", href: "/admin/masters?master=products", actionLabel: "Configure Products", done: isReady("products") },
    { key: "product_pricing", label: "Product Prices (MRP / PTR / PTS)", description: find("product_pricing")?.detail ?? "", href: "/admin/product-prices", actionLabel: "Set Product Prices", done: isReady("product_pricing") },
    { key: "company_inventory", label: "Company Inventory / Stock", description: find("company_inventory")?.detail ?? "", href: "/stock-statement", actionLabel: "Manage Stock", done: isReady("company_inventory") },
    { key: "competitors", label: "Competitors", description: find("competitors")?.detail ?? "", href: "/admin/masters?master=competitors", actionLabel: "Configure Competitors", done: isReady("competitors") },
    { key: "visit_template", label: "Visit Template", description: find("visit_template")?.detail ?? "", href: "/admin/visit-templates", actionLabel: "Configure Template", done: isReady("visit_template") },
    { key: "active_products", label: "Assign Active Products", description: find("active_products")?.detail ?? "", href: "/admin/visit-templates", actionLabel: "Assign Products", done: isReady("active_products") },
    { key: "hrm_office_timings", label: "HRM Office Timings & Lock", description: find("hrm_office_timings")?.detail ?? "", href: "/hrm", actionLabel: "Configure HRM", done: isReady("hrm_office_timings") },
    { key: "users", label: "Users & Permissions", description: find("users")?.detail ?? "", href: "/admin/users", actionLabel: "Manage Users & Roles", done: isReady("users") && isReady("permissions") },
    { key: "ready", label: "Ready", description: readiness.overallReady ? "The system is ready for field use." : "Not yet -- complete the steps above first.", href: "/admin/system-readiness", actionLabel: "View Full Readiness", done: readiness.overallReady },
  ];

  const completedCount = steps.filter((step) => step.done).length;
  const completionPercent = Math.round((completedCount / steps.length) * 100);

  return (
    <AppShell>
      <div className="space-y-5">
        <PageHeader
          title="Admin Setup Wizard"
          description="Follow these steps in order to take the system from empty to ready for field use."
          meta={<p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Configuration</p>}
        />

        <PageHelp
          purpose="Walks a new administrator through every prerequisite for Retailer Visits, in the order it needs to happen, instead of guessing which master data matters."
          workflow={["Complete each step below in order", "Use the button on each step to jump straight to where it's configured", "Watch the completion percentage climb to 100%"]}
          nextStep={completedCount < steps.length ? `Complete "${steps.find((s) => !s.done)?.label}" next.` : "Setup is complete -- field users can start creating Retailer Visits."}
        />

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-bold text-slate-700">Setup completion</p>
            <span className="text-sm font-black text-brand-800">{completionPercent}%</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${completionPercent}%` }} />
          </div>
          {completionPercent < 100 && (
            <p className="mt-2 text-xs text-amber-700">Setup is not complete -- do not assume field users can fully use the system until this reaches 100%.</p>
          )}
        </Card>

        {readiness.isLoading ? (
          <Card className="p-6"><LoadingState rows={4} /></Card>
        ) : (
          <ol className="space-y-3">
            {steps.map((step, index) => (
              <li key={step.key}>
                <Card className={`flex flex-wrap items-center justify-between gap-3 p-4 ${step.done ? "border-emerald-200" : ""}`}>
                  <div className="flex items-center gap-3">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-black ${step.done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                      {step.done ? <Check size={16} /> : index + 1}
                    </span>
                    <div>
                      <p className="font-bold text-slate-800">{step.label}</p>
                      <p className="text-xs text-slate-500">{step.description}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {step.done ? <Badge tone="green">Done</Badge> : <Badge tone="amber">Pending</Badge>}
                    <Link href={step.href}>
                      <Button type="button" variant="secondary">
                        {step.actionLabel}
                      </Button>
                    </Link>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        )}
      </div>
    </AppShell>
  );
}
