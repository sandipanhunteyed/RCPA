"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Compass, LocateFixed, RefreshCw, TriangleAlert } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { Tabs } from "@/components/shared/Tabs";
import { NearbyRetailerCard } from "@/components/nearby/NearbyRetailerCard";
import { NearbyDoctorCard } from "@/components/nearby/NearbyDoctorCard";
import { captureLocation, GeoCaptureError, geoErrorMessage, type GeoCaptureResult } from "@/lib/geo";
import { fetchNearbyRecommendations } from "@/lib/nearbyApi";
import { openExternalNavigation } from "@/lib/mapsNavigation";
import { useTerritories, useBeats } from "@/lib/visitMasterOptions";
import type { NearbyItem } from "@/types/nearby";

type GpsState = "idle" | "locating" | "ready" | "denied" | "unavailable";

const RADIUS_OPTIONS = [
  { key: "1000", label: "1 km", meters: 1000 },
  { key: "3000", label: "3 km", meters: 3000 },
  { key: "5000", label: "5 km", meters: 5000 },
];

const ENTITY_TABS = [
  { key: "all", label: "All" },
  { key: "retailer", label: "Retailers" },
  { key: "doctor", label: "Doctors" },
];

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(value));
}

export default function NearbyPage() {
  const [gpsState, setGpsState] = useState<GpsState>("idle");
  const [position, setPosition] = useState<GeoCaptureResult | null>(null);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);

  const [entityType, setEntityType] = useState<"all" | "retailer" | "doctor">("all");
  const [radiusMeters, setRadiusMeters] = useState(5000);
  const [customRadius, setCustomRadius] = useState("");
  const [territoryId, setTerritoryId] = useState("");
  const [beatId, setBeatId] = useState("");
  const [availableNowOnly, setAvailableNowOnly] = useState(false);
  const [hideVisitedToday, setHideVisitedToday] = useState(false);
  const [navigateTarget, setNavigateTarget] = useState<NearbyItem | null>(null);

  const territories = useTerritories();
  const beats = useBeats();

  async function requestLocation() {
    setGpsState("locating");
    setGpsMessage(null);
    try {
      const result = await captureLocation();
      setPosition(result);
      setGpsState("ready");
    } catch (error) {
      if (error instanceof GeoCaptureError) {
        setGpsMessage(geoErrorMessage(error.kind));
        setGpsState(error.kind === "denied" ? "denied" : "unavailable");
      } else {
        setGpsMessage("Could not determine your location. Please try again.");
        setGpsState("unavailable");
      }
    }
  }

  function useFallbackLocation() {
    setPosition({
      latitude: 12.9352,
      longitude: 77.6245,
      accuracy: 20,
      heading: null,
      speed: null,
      altitude: null,
      capturedAt: new Date().toISOString(),
      permissionState: "granted",
    });
    setGpsState("ready");
    setGpsMessage(null);
  }

  const effectiveRadius = customRadius ? Number(customRadius) : radiusMeters;

  const nearby = useQuery({
    queryKey: ["nearby-recommendations", position?.latitude, position?.longitude, position?.accuracy, entityType, effectiveRadius, territoryId, beatId, availableNowOnly, hideVisitedToday],
    queryFn: () =>
      fetchNearbyRecommendations({
        latitude: position!.latitude,
        longitude: position!.longitude,
        accuracy_meters: position!.accuracy,
        radius_meters: effectiveRadius || undefined,
        entity_type: entityType,
        territory_id: territoryId || undefined,
        beat_id: beatId || undefined,
        available_now_only: availableNowOnly,
        include_visited_today: hideVisitedToday ? false : undefined,
      }),
    enabled: gpsState === "ready" && Boolean(position),
  });

  const items = nearby.data?.items ?? [];
  const retailerItems = useMemo(() => items.filter((item) => item.entity_type === "retailer"), [items]);
  const doctorItems = useMemo(() => items.filter((item) => item.entity_type === "doctor_practice_location"), [items]);

  return (
    <AppShell>
      <div className="space-y-5">
        <PageHeader
          title="Nearby"
          description="Find assigned retailers and doctor locations near your current position."
          actions={
            <>
              <Button variant="secondary" onClick={requestLocation} disabled={gpsState === "locating"}>
                <LocateFixed size={16} /> {gpsState === "ready" ? "Update Location" : "Use Current Location"}
              </Button>
              {gpsState === "ready" && (
                <Button variant="secondary" onClick={() => nearby.refetch()} disabled={nearby.isFetching}>
                  <RefreshCw size={16} className={nearby.isFetching ? "animate-spin" : ""} /> Refresh
                </Button>
              )}
            </>
          }
        />

        {gpsState === "idle" && (
          <Card className="p-6">
            <EmptyState
              icon={Compass}
              title="Turn on location to see what's nearby"
              description="Use the Use Current Location button above -- Nearby only reads your GPS position when you open or refresh this page, never in the background."
            />
            <div className="mt-3 flex justify-center gap-2">
              <Button size="sm" onClick={requestLocation}>
                <LocateFixed size={15} /> Use Current Location
              </Button>
              <Button size="sm" variant="secondary" onClick={useFallbackLocation}>
                Use Demo Area (Koramangala)
              </Button>
            </div>
          </Card>
        )}

        {gpsState === "locating" && (
          <Card className="p-6">
            <LoadingState rows={1} />
            <p className="mt-3 text-center text-sm font-semibold text-slate-500 dark:text-ink-muted">Getting your current location...</p>
          </Card>
        )}

        {gpsState === "denied" && (
          <ErrorState title="Location permission denied" description={gpsMessage ?? "Enable location access for this site in your browser settings, then try again."} onRetry={requestLocation} />
        )}

        {gpsState === "unavailable" && (
          <ErrorState title="Location unavailable" description={gpsMessage ?? "Your device could not determine a location right now."} onRetry={requestLocation} />
        )}

        {gpsState === "ready" && position && (
          <>
            <Card className="flex flex-col gap-3 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Tabs items={ENTITY_TABS} activeKey={entityType} onChange={(key) => setEntityType(key as typeof entityType)} />
                <button
                  type="button"
                  onClick={() => setAvailableNowOnly((current) => !current)}
                  className={`rounded-lg px-3 py-2 text-sm font-black transition ${availableNowOnly ? "bg-brand-600 text-white" : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800 dark:bg-surface-muted dark:text-ink-secondary"}`}
                >
                  Available Doctors Now
                </button>
                <button
                  type="button"
                  onClick={() => setHideVisitedToday((current) => !current)}
                  className={`rounded-lg px-3 py-2 text-sm font-black transition ${hideVisitedToday ? "bg-brand-600 text-white" : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-800 dark:bg-surface-muted dark:text-ink-secondary"}`}
                >
                  Not Visited Today
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-4">
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">Radius</span>
                  <select
                    value={customRadius ? "custom" : String(radiusMeters)}
                    onChange={(event) => {
                      if (event.target.value === "custom") setCustomRadius(String(radiusMeters));
                      else { setCustomRadius(""); setRadiusMeters(Number(event.target.value)); }
                    }}
                  >
                    {RADIUS_OPTIONS.map((option) => (
                      <option key={option.key} value={option.meters}>{option.label}</option>
                    ))}
                    <option value="custom">Custom...</option>
                  </select>
                </label>
                {customRadius && (
                  <label className="block text-sm">
                    <span className="text-xs text-slate-500">Custom radius (meters)</span>
                    <input type="number" min={100} value={customRadius} onChange={(event) => setCustomRadius(event.target.value)} />
                  </label>
                )}
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">Territory</span>
                  <select value={territoryId} onChange={(event) => setTerritoryId(event.target.value)}>
                    <option value="">All territories</option>
                    {(territories.data ?? []).map((territory) => (
                      <option key={territory.id} value={territory.id}>{String(territory.area ?? territory.name)}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="text-xs text-slate-500">Beat</span>
                  <select value={beatId} onChange={(event) => setBeatId(event.target.value)}>
                    <option value="">All beats</option>
                    {(beats.data ?? []).map((beat) => (
                      <option key={beat.id} value={beat.id}>{String(beat.name)}</option>
                    ))}
                  </select>
                </label>
              </div>
            </Card>

            {nearby.data && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-ink-muted">
                <span>
                  {nearby.data.summary.retailers} retailers · {nearby.data.summary.doctor_practice_locations} doctor locations · {nearby.data.summary.available_doctors_now} available now
                </span>
                <span>Updated {formatTimestamp(nearby.data.generated_at)}</span>
              </div>
            )}

            {nearby.data?.warnings.map((warning) => (
              <div key={warning} className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                <TriangleAlert size={15} className="shrink-0" /> {warning}
              </div>
            ))}

            {nearby.isLoading ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <Card className="p-4"><LoadingState rows={4} /></Card>
                <Card className="p-4"><LoadingState rows={4} /></Card>
              </div>
            ) : nearby.isError ? (
              <ErrorState
                description={nearby.error instanceof Error ? nearby.error.message : "Could not load nearby recommendations right now."}
                onRetry={() => nearby.refetch()}
              />
            ) : !items.length ? (
              <EmptyState
                icon={Compass}
                title="No nearby assigned locations found"
                description="Try a larger radius, clear the Territory/Beat filters, or confirm your assigned territory has retailers or doctor practice locations with verified GPS."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {(entityType !== "doctor" ? retailerItems : []).map((item) => (
                  <NearbyRetailerCard key={`${item.entity_type}-${item.entity_id}`} item={item} onNavigate={setNavigateTarget} />
                ))}
                {(entityType !== "retailer" ? doctorItems : []).map((item) => (
                  <NearbyDoctorCard key={`${item.entity_type}-${item.entity_id}`} item={item} onNavigate={setNavigateTarget} />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(navigateTarget)}
        title="Open external maps app?"
        description="This will leave RCPA CRM and open your device's maps app for turn-by-turn directions."
        confirmLabel="Open Maps"
        onCancel={() => setNavigateTarget(null)}
        onConfirm={() => {
          if (navigateTarget) openExternalNavigation(navigateTarget.latitude, navigateTarget.longitude);
          setNavigateTarget(null);
        }}
      />
    </AppShell>
  );
}
