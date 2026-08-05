"use client";

import Link from "next/link";
import { MapPin, Navigation, Stethoscope } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDistance } from "@/components/nearby/formatDistance";
import type { NearbyItem } from "@/types/nearby";

export function NearbyDoctorCard({ item, onNavigate }: { item: NearbyItem; onNavigate: (item: NearbyItem) => void }) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
            <Stethoscope size={18} />
          </div>
          <div className="min-w-0">
            <p className="truncate font-black text-slate-900 dark:text-ink-primary">{item.doctor_name}</p>
            <p className="truncate text-xs font-semibold text-slate-500 dark:text-ink-muted">{item.name}</p>
          </div>
        </div>
        <span className="shrink-0 text-sm font-black text-brand-700 dark:text-brand-300">{formatDistance(item.distance_meters)}</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={item.available_now ? "green" : "slate"}>{item.available_now ? "Available now" : "Not available now"}</Badge>
        {item.inside_geofence && <Badge tone="blue">Inside arrival radius</Badge>}
      </div>

      <p className="text-xs font-semibold text-slate-500 dark:text-ink-muted">{item.next_schedule_text}</p>
      <p className="text-xs text-slate-500 dark:text-ink-muted">
        {[item.territory_name].filter(Boolean).join(" · ") || "No territory on file"}
      </p>
      <p className="text-xs font-semibold text-slate-500 dark:text-ink-muted">{item.recommendation_reason}</p>

      <div className="mt-1 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => onNavigate(item)}>
          <Navigation size={15} /> Navigate
        </Button>
        <Link href="/admin/masters?master=doctors">
          <Button variant="ghost">
            <Stethoscope size={15} /> View Doctor
          </Button>
        </Link>
        <Link href="/admin/masters?master=practice_locations">
          <Button variant="ghost">
            <MapPin size={15} /> View Practice Location
          </Button>
        </Link>
      </div>
    </Card>
  );
}
