"use client";

import Link from "next/link";
import { MapPin, Navigation, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDistance } from "@/components/nearby/formatDistance";
import type { NearbyItem } from "@/types/nearby";

export function NearbyRetailerCard({ item, onNavigate }: { item: NearbyItem; onNavigate: (item: NearbyItem) => void }) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
            <Store size={18} />
          </div>
          <div className="min-w-0">
            <p className="truncate font-black text-slate-900 dark:text-ink-primary">{item.name}</p>
            <p className="text-xs font-semibold text-slate-500 dark:text-ink-muted">
              {[item.territory_name, item.beat_name].filter(Boolean).join(" · ") || "No territory/beat on file"}
            </p>
          </div>
        </div>
        <span className="shrink-0 text-sm font-black text-brand-700 dark:text-brand-300">{formatDistance(item.distance_meters)}</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={item.visited_today ? "slate" : "green"}>{item.visited_today ? "Visited today" : "Not visited today"}</Badge>
        {item.inside_geofence && <Badge tone="blue">Inside arrival radius</Badge>}
        {item.pending_order_followup && <Badge tone="amber">Pending order</Badge>}
      </div>

      <p className="text-xs font-semibold text-slate-500 dark:text-ink-muted">{item.recommendation_reason}</p>

      <div className="mt-1 flex flex-wrap gap-2">
        {item.can_start_retailer_visit && (
          <Link href={`/retailer-visits/new?retailer_id=${item.entity_id}`}>
            <Button>Start Visit</Button>
          </Link>
        )}
        <Button variant="secondary" onClick={() => onNavigate(item)}>
          <Navigation size={15} /> Navigate
        </Button>
        <Link href="/admin/masters?master=retailers">
          <Button variant="ghost">
            <MapPin size={15} /> View Retailer
          </Button>
        </Link>
      </div>
    </Card>
  );
}
