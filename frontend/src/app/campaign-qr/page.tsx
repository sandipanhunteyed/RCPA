"use client";

import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { CampaignQrPanel } from "@/components/campaigns/CampaignQrPanel";

export default function CampaignQrPage() {
  return (
    <AppShell>
      <PageHeader
        title="Campaign QR & Patient Leads"
        description="Select a Medicine Campaign and Doctor to generate a unique QR code for patient registration."
      />
      <CampaignQrPanel />
    </AppShell>
  );
}
