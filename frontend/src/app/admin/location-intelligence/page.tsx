"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Compass, Info } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { fetchLocationIntelligenceSettings, updateLocationIntelligenceSettings } from "@/lib/nearbyApi";
import type { LocationIntelligenceSettings, LocationIntelligenceSettingsUpdate } from "@/types/nearby";

type FormState = Omit<LocationIntelligenceSettingsUpdate, keyof {}> & Record<string, boolean | number>;

function toFormState(settings: LocationIntelligenceSettings): FormState {
  return {
    nearby_suggestions_enabled: settings.nearby_suggestions_enabled,
    default_search_radius_meters: settings.default_search_radius_meters,
    maximum_search_radius_meters: settings.maximum_search_radius_meters,
    maximum_result_count: settings.maximum_result_count,
    default_retailer_geofence_radius_meters: settings.default_retailer_geofence_radius_meters,
    default_doctor_geofence_radius_meters: settings.default_doctor_geofence_radius_meters,
    minimum_acceptable_accuracy_meters: settings.minimum_acceptable_accuracy_meters,
    include_visited_today: settings.include_visited_today,
    prioritize_unvisited: settings.prioritize_unvisited,
    prioritize_doctor_schedule: settings.prioritize_doctor_schedule,
    prioritize_due_followups: settings.prioritize_due_followups,
    prioritize_pending_order_followups: settings.prioritize_pending_order_followups,
    allow_unverified_locations: settings.allow_unverified_locations,
    recommendation_refresh_distance_meters: settings.recommendation_refresh_distance_meters,
    notification_cooldown_minutes: settings.notification_cooldown_minutes,
  };
}

function Toggle({ label, help, checked, onChange, disabled }: { label: string; help: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-3 rounded-xl border border-slate-100 p-3 text-sm normal-case tracking-normal dark:border-line ${disabled ? "opacity-60" : ""}`}>
      <input type="checkbox" className="mt-0.5 size-4" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <span className="block font-bold text-slate-800 dark:text-ink-primary">{label}</span>
        <span className="block text-xs text-slate-500 dark:text-ink-muted">{help}</span>
      </span>
    </label>
  );
}

function NumberField({ label, help, value, onChange, min = 0, disabled }: { label: string; help: string; value: number; onChange: (value: number) => void; min?: number; disabled?: boolean }) {
  return (
    <label className="block text-sm">
      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</span>
      <input type="number" min={min} value={value} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))} />
      <span className="mt-1 block text-xs text-slate-400">{help}</span>
    </label>
  );
}

export default function LocationIntelligencePage() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["location-intelligence-settings"], queryFn: fetchLocationIntelligenceSettings });
  const [form, setForm] = useState<FormState | null>(null);

  useEffect(() => {
    if (settings.data) setForm(toFormState(settings.data));
  }, [settings.data]);

  const dirty = Boolean(settings.data && form && JSON.stringify(toFormState(settings.data)) !== JSON.stringify(form));

  const save = useMutation({
    mutationFn: () => updateLocationIntelligenceSettings(form as LocationIntelligenceSettingsUpdate),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["location-intelligence-settings"] });
      toast({ title: "Location Intelligence settings saved", tone: "success" });
    },
    onError: (error) => toast({ title: "Could not save settings", description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <PageHeader
          title="Location Intelligence"
          description="Controls the Nearby Retailers / Nearby Doctors recommendation feed field staff see -- search radius, arrival geofences, GPS quality thresholds and ranking priorities."
          meta={<p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">Configuration</p>}
          actions={
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? "Saving..." : "Save Settings"}
            </Button>
          }
        />

        {settings.data && (
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <div className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300"><Info size={18} /></div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-800 dark:text-ink-primary">
                Distances are currently calculated with a server-side Haversine formula, not PostGIS.
              </p>
              <p className="text-xs text-slate-500 dark:text-ink-muted">
                PostGIS is not enabled in this environment. Nearby search still runs entirely server-side (an indexed bounding-box pre-filter, then exact distance ranking) --
                nothing is sent to the device to filter. PostGIS remains the target for a future environment that has it.
              </p>
            </div>
            <Badge tone="amber">Haversine fallback</Badge>
          </Card>
        )}

        {settings.isLoading || !form ? (
          <Card className="p-6"><LoadingState rows={6} /></Card>
        ) : (
          <>
            <Card className="space-y-3 p-5">
              <h3 className="section-title">General</h3>
              <Toggle
                label="Enable Nearby suggestions"
                help="When off, the Nearby page tells field staff it is disabled instead of showing recommendations."
                checked={Boolean(form.nearby_suggestions_enabled)}
                onChange={(value) => set("nearby_suggestions_enabled", value)}
              />
              <Toggle
                label="Background suggestions"
                help="Reserved for a future phase -- always off. This release only looks up nearby locations while an MR has the Nearby page open, never in the background."
                checked={false}
                disabled
                onChange={() => {}}
              />
            </Card>

            <Card className="space-y-3 p-5">
              <h3 className="section-title">Search Radius</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <NumberField label="Default radius (m)" help="Used when an MR hasn't picked a radius." value={Number(form.default_search_radius_meters)} onChange={(value) => set("default_search_radius_meters", value)} min={100} />
                <NumberField label="Maximum radius (m)" help="The largest radius any request may ask for." value={Number(form.maximum_search_radius_meters)} onChange={(value) => set("maximum_search_radius_meters", value)} min={100} />
                <NumberField label="Maximum results" help="Caps how many cards the Nearby page can return in one request." value={Number(form.maximum_result_count)} onChange={(value) => set("maximum_result_count", value)} min={1} />
              </div>
            </Card>

            <Card className="space-y-3 p-5">
              <h3 className="section-title">Arrival Geofence</h3>
              <p className="muted-copy">Used by the Navigate/arrival check and by the "Inside arrival radius" ranking boost. A Retailer or Practice Location's own override always wins over these defaults.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberField label="Default retailer radius (m)" help="Applies when a retailer has no geofence override set on its own record." value={Number(form.default_retailer_geofence_radius_meters)} onChange={(value) => set("default_retailer_geofence_radius_meters", value)} />
                <NumberField label="Default doctor radius (m)" help="Applies when a practice location has no geofence override set." value={Number(form.default_doctor_geofence_radius_meters)} onChange={(value) => set("default_doctor_geofence_radius_meters", value)} />
              </div>
            </Card>

            <Card className="space-y-3 p-5">
              <h3 className="section-title">GPS Quality</h3>
              <NumberField label="Minimum acceptable accuracy (m)" help="A GPS reading worse than 3x this value is rejected outright; between 1x-3x shows a low-accuracy warning." value={Number(form.minimum_acceptable_accuracy_meters)} onChange={(value) => set("minimum_acceptable_accuracy_meters", value)} min={1} />
              <Toggle
                label="Allow unverified locations for Managers and Admins"
                help="Medical Representatives always see verified locations only, regardless of this setting. When on, Managers/Admins also see retailers and practice locations whose GPS hasn't been verified yet."
                checked={Boolean(form.allow_unverified_locations)}
                onChange={(value) => set("allow_unverified_locations", value)}
              />
            </Card>

            <Card className="space-y-3 p-5">
              <h3 className="section-title">Ranking Priorities</h3>
              <p className="muted-copy">Each toggle adds weight to that factor in the recommendation ranking -- distance always contributes the most.</p>
              <Toggle label="Include locations visited today" help="When off, retailers already visited today by this MR are hidden by default (still overridable per request)." checked={Boolean(form.include_visited_today)} onChange={(value) => set("include_visited_today", value)} />
              <Toggle label="Prioritize not-yet-visited retailers" help="Ranks a retailer not visited today above one already visited, distance being equal." checked={Boolean(form.prioritize_unvisited)} onChange={(value) => set("prioritize_unvisited", value)} />
              <Toggle label="Prioritize doctors available now" help="Ranks a doctor practice location currently inside its scheduled hours above one that isn't." checked={Boolean(form.prioritize_doctor_schedule)} onChange={(value) => set("prioritize_doctor_schedule", value)} />
              <Toggle label="Prioritize pending order follow-ups" help="Ranks a retailer with an unfulfilled order above one without." checked={Boolean(form.prioritize_pending_order_followups)} onChange={(value) => set("prioritize_pending_order_followups", value)} />
              <Toggle
                label="Prioritize due follow-ups"
                help="Stored for a future phase -- has no effect yet. There is currently no reliable link between a Reminder and a specific Retailer or Practice Location record to compute this from."
                checked={Boolean(form.prioritize_due_followups)}
                disabled
                onChange={(value) => set("prioritize_due_followups", value)}
              />
            </Card>

            <Card className="space-y-3 p-5">
              <h3 className="section-title">Reserved for Background Refresh (Not Active)</h3>
              <p className="muted-copy">
                Stored now so this doesn't require another migration once a background-refresh phase is built. Not read anywhere in this release --
                Nearby only looks up your position when you open or refresh the page.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberField label="Refresh distance (m)" help="Reserved." value={Number(form.recommendation_refresh_distance_meters)} onChange={(value) => set("recommendation_refresh_distance_meters", value)} disabled />
                <NumberField label="Notification cooldown (minutes)" help="Reserved." value={Number(form.notification_cooldown_minutes)} onChange={(value) => set("notification_cooldown_minutes", value)} disabled />
              </div>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
