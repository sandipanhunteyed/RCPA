"use client";

import Link from "next/link";
import { Briefcase, MapPin, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";

export type VisitModeKey = "doctor" | "retailer" | "stockist" | "submitted";

export function VisitModeTabs({ active }: { active: VisitModeKey }) {
  if (active === "submitted") return null;

  const tabs: { key: VisitModeKey; href: string; label: string; icon: typeof MapPin }[] = [
    { key: "retailer", href: "/retailer-visits", label: "Retailer / Chemist Visit", icon: MapPin },
    { key: "doctor", href: "/doctor-visits", label: "Doctor Visit", icon: Stethoscope },
    { key: "stockist", href: "/stockist-visits", label: "Stockist Visit", icon: Briefcase },
  ];

  return (
    <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
      {tabs.map((t) => {
        const Icon = t.icon;
        return (
          <Link key={t.key} href={t.href}>
            <Button size="sm" variant={active === t.key ? "primary" : "secondary"}>
              <Icon size={14} /> {t.label}
            </Button>
          </Link>
        );
      })}
    </div>
  );
}
