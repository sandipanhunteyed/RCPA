"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, MapPin, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { checkInVisit, checkOutVisit } from "@/lib/retailerVisitApi";
import { captureLocation, estimateHaversineMeters, evaluateAccuracy, evaluateRadius, geoErrorMessage, GeoCaptureError, type GeoCaptureResult } from "@/lib/geo";
import { useRetailer } from "@/lib/visitMasterOptions";
import type { RetailerVisitDetail, VisitCheckInPayload } from "@/types/retailerVisit";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

function formatCoord(value: number) {
  return value.toFixed(6);
}

export function GpsActionPanel({
  mode,
  visit,
  template,
  readOnly,
  onSuccess,
}: {
  mode: "check-in" | "check-out";
  visit: RetailerVisitDetail;
  template: VisitTemplateDetail;
  readOnly: boolean;
  onSuccess: (visit: RetailerVisitDetail) => void;
}) {
  const qc = useQueryClient();
  const retailer = useRetailer(visit.retailer_id);
  const [captured, setCaptured] = useState<GeoCaptureResult | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [reason, setReason] = useState("");
  const [manualEntry, setManualEntry] = useState(false);
  const [manualLat, setManualLat] = useState("");
  const [manualLng, setManualLng] = useState("");

  const alreadyDone = mode === "check-in" ? Boolean(visit.check_in_at) : Boolean(visit.check_out_at);
  const canAttempt = mode === "check-in" ? visit.status === "draft" : Boolean(visit.check_in_at);

  const estimatedDistance =
    captured && retailer.data?.latitude != null && retailer.data?.longitude != null
      ? estimateHaversineMeters(captured.latitude, captured.longitude, Number(retailer.data.latitude), Number(retailer.data.longitude))
      : null;

  const accuracyAssessment = captured ? evaluateAccuracy(captured.accuracy, template.minimum_accuracy) : "unknown";
  const radiusAssessment = evaluateRadius(estimatedDistance, template.allowed_radius, template.radius_behavior);
  const needsOverrideReason =
    template.manual_override_reason_required && (accuracyAssessment === "low_accuracy" || radiusAssessment === "warn" || radiusAssessment === "block" || manualEntry);
  const isBlocked = !template.manual_override_allowed && radiusAssessment === "block";

  const mutation = useMutation({
    mutationFn: (payload: VisitCheckInPayload) => (mode === "check-in" ? checkInVisit(visit.id, payload) : checkOutVisit(visit.id, payload)),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ["retailer-visit", visit.id] });
      toast({ title: mode === "check-in" ? "Checked in" : "Checked out", tone: "success" });
      onSuccess(updated);
    },
    onError: (error) => toast({ title: `Could not ${mode === "check-in" ? "check in" : "check out"}`, description: error instanceof Error ? error.message : "Please try again.", tone: "error" }),
  });

  async function handleCapture() {
    setCaptureError(null);
    setCapturing(true);
    try {
      const result = await captureLocation();
      setCaptured(result);
      setManualEntry(false);
    } catch (error) {
      if (error instanceof GeoCaptureError) setCaptureError(error.message);
      else setCaptureError(geoErrorMessage("unavailable"));
    } finally {
      setCapturing(false);
    }
  }

  function submit() {
    if (needsOverrideReason && !reason.trim()) {
      toast({ title: "Reason required", description: "Explain why an override is needed before continuing.", tone: "error" });
      return;
    }
    if (manualEntry) {
      const lat = Number(manualLat);
      const lng = Number(manualLng);
      if (!manualLat || !manualLng || Number.isNaN(lat) || Number.isNaN(lng)) {
        toast({ title: "Enter valid coordinates", tone: "error" });
        return;
      }
      mutation.mutate({
        latitude: lat,
        longitude: lng,
        accuracy_meters: 9999,
        location_source: "manual",
        permission_state: "denied",
        location_exception_reason: reason.trim() || undefined,
      });
      return;
    }
    if (!captured) return;
    mutation.mutate({
      latitude: captured.latitude,
      longitude: captured.longitude,
      accuracy_meters: captured.accuracy,
      location_source: "gps",
      permission_state: captured.permissionState,
      heading: captured.heading,
      speed: captured.speed,
      altitude: captured.altitude,
      location_exception_reason: reason.trim() || undefined,
    });
  }

  if (alreadyDone) {
    const lat = mode === "check-in" ? visit.check_in_latitude : visit.check_out_latitude;
    const lng = mode === "check-in" ? visit.check_in_longitude : visit.check_out_longitude;
    const accuracy = mode === "check-in" ? visit.check_in_accuracy_meters : visit.check_out_accuracy_meters;
    const at = mode === "check-in" ? visit.check_in_at : visit.check_out_at;
    return (
      <Card className="p-4">
        <p className="text-sm font-black text-brand-900">{mode === "check-in" ? "Checked in" : "Checked out"}</p>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-sm text-slate-600 sm:grid-cols-4">
          <div><dt className="text-xs uppercase text-slate-400">Coordinates</dt><dd>{lat != null && lng != null ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}` : "-"}</dd></div>
          <div><dt className="text-xs uppercase text-slate-400">Accuracy</dt><dd>{accuracy != null ? `${Number(accuracy).toFixed(0)} m` : "-"}</dd></div>
          {mode === "check-in" && <div><dt className="text-xs uppercase text-slate-400">Distance from retailer</dt><dd>{visit.retailer_distance_meters != null ? `${Number(visit.retailer_distance_meters).toFixed(0)} m` : "Not available"}</dd></div>}
          <div><dt className="text-xs uppercase text-slate-400">Time</dt><dd>{at ? new Date(at).toLocaleString() : "-"}</dd></div>
        </dl>
      </Card>
    );
  }

  if (!canAttempt) {
    return (
      <Card className="p-4 text-sm text-slate-500">
        {mode === "check-in" ? "Check-in is only available while the visit is in draft." : "Check-in must be completed before check-out."}
      </Card>
    );
  }

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-black text-brand-900">{mode === "check-in" ? "GPS Check-in" : "GPS Check-out"}</p>
          <p className="mt-1 text-sm text-slate-500">
            We use your device location to confirm this visit happened at the retailer. Location is only requested when you tap the button below.
          </p>
        </div>
        <MapPin className="shrink-0 text-brand-600" size={20} aria-hidden="true" />
      </div>

      {!readOnly && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={handleCapture} disabled={capturing}>
            {capturing ? <Loader2 className="animate-spin" size={16} /> : <MapPin size={16} />}
            {capturing ? "Capturing..." : "Capture Current Location"}
          </Button>
          {captured && (
            <Button type="button" variant="ghost" onClick={handleCapture} disabled={capturing}>
              <RefreshCcw size={14} /> Retry
            </Button>
          )}
        </div>
      )}

      {captureError && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {captureError}
          {template.manual_override_allowed && !readOnly && (
            <button type="button" className="ml-2 font-bold underline" onClick={() => setManualEntry(true)}>
              Enter location manually
            </button>
          )}
        </div>
      )}

      {manualEntry && !readOnly && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="block text-sm" htmlFor="manual-lat">
            <span className="text-xs font-bold uppercase text-slate-500">Latitude</span>
            <input id="manual-lat" type="number" step="0.000001" value={manualLat} onChange={(event) => setManualLat(event.target.value)} />
          </label>
          <label className="block text-sm" htmlFor="manual-lng">
            <span className="text-xs font-bold uppercase text-slate-500">Longitude</span>
            <input id="manual-lng" type="number" step="0.000001" value={manualLng} onChange={(event) => setManualLng(event.target.value)} />
          </label>
        </div>
      )}

      {captured && (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm text-slate-600 sm:grid-cols-4">
          <div><dt className="text-xs uppercase text-slate-400">Latitude</dt><dd>{formatCoord(captured.latitude)}</dd></div>
          <div><dt className="text-xs uppercase text-slate-400">Longitude</dt><dd>{formatCoord(captured.longitude)}</dd></div>
          <div><dt className="text-xs uppercase text-slate-400">Accuracy</dt><dd>{captured.accuracy.toFixed(0)} m {accuracyAssessment === "low_accuracy" && <span className="font-bold text-amber-600">(low)</span>}</dd></div>
          {estimatedDistance != null && <div><dt className="text-xs uppercase text-slate-400">Estimated distance</dt><dd>{estimatedDistance.toFixed(0)} m</dd></div>}
        </dl>
      )}

      {retailer.data && retailer.data.latitude == null && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-700">This retailer has no verified master GPS location yet, so distance cannot be compared.</p>
      )}

      {accuracyAssessment === "low_accuracy" && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-700">Accuracy is worse than the configured minimum. You may retry for a better fix.</p>
      )}
      {radiusAssessment === "warn" && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-700">You appear to be outside the expected radius of this retailer. Review before continuing.</p>}
      {radiusAssessment === "block" && (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2 text-sm text-rose-700">
          You are outside the allowed radius. {template.manual_override_allowed ? "An override reason is required to continue." : "This action is blocked by company policy."}
        </p>
      )}

      {needsOverrideReason && !readOnly && (
        <label className="mt-3 block text-sm" htmlFor="override-reason">
          <span className="text-xs font-bold uppercase text-slate-500">Override reason</span>
          <textarea id="override-reason" className="mt-1 w-full" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain why this visit is being recorded despite the GPS warning" />
        </label>
      )}

      {!readOnly && (
        <div className="mt-4">
          <Button type="button" onClick={submit} disabled={(!captured && !manualEntry) || mutation.isPending || isBlocked}>
            {mutation.isPending ? <Loader2 className="animate-spin" size={16} /> : <MapPin size={16} />}
            {mode === "check-in" ? "Confirm Check-in" : "Confirm Check-out"}
          </Button>
        </div>
      )}
    </Card>
  );
}
