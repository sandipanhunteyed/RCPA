"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";

export default function VisitsHubRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/retailer-visits");
  }, [router]);

  return (
    <AppShell>
      <p className="py-12 text-center text-sm text-slate-500">Opening Visits...</p>
    </AppShell>
  );
}
