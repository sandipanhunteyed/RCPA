export type GeoErrorKind = "denied" | "unavailable" | "timeout" | "unsupported";

export class GeoCaptureError extends Error {
  constructor(public kind: GeoErrorKind, message: string) {
    super(message);
  }
}

export type GeoCaptureResult = {
  latitude: number;
  longitude: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
  altitude: number | null;
  capturedAt: string;
  permissionState: "granted";
};

const GEO_ERROR_MESSAGES: Record<GeoErrorKind, string> = {
  denied: "Location permission was denied. Enable location access for this site and try again.",
  unavailable: "Your device could not determine a location right now. Move to an open area and retry.",
  timeout: "Location capture timed out. Please retry.",
  unsupported: "This browser does not support location capture.",
};

export function geoErrorMessage(kind: GeoErrorKind): string {
  return GEO_ERROR_MESSAGES[kind];
}

/** Wraps navigator.geolocation.getCurrentPosition in a promise. Never called automatically --
 * only in direct response to a user tapping "Capture Current Location". */
export function captureLocation(): Promise<GeoCaptureResult> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new GeoCaptureError("unsupported", GEO_ERROR_MESSAGES.unsupported));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          heading: Number.isFinite(position.coords.heading ?? NaN) ? (position.coords.heading as number) : null,
          speed: Number.isFinite(position.coords.speed ?? NaN) ? (position.coords.speed as number) : null,
          altitude: Number.isFinite(position.coords.altitude ?? NaN) ? (position.coords.altitude as number) : null,
          capturedAt: new Date(position.timestamp).toISOString(),
          permissionState: "granted",
        });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) reject(new GeoCaptureError("denied", GEO_ERROR_MESSAGES.denied));
        else if (error.code === error.TIMEOUT) reject(new GeoCaptureError("timeout", GEO_ERROR_MESSAGES.timeout));
        else reject(new GeoCaptureError("unavailable", GEO_ERROR_MESSAGES.unavailable));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

export type AccuracyAssessment = "ok" | "low_accuracy" | "unknown";

export function evaluateAccuracy(accuracy: number | null | undefined, minimumAccuracy: number | string | null | undefined): AccuracyAssessment {
  if (accuracy == null) return "unknown";
  const minimum = minimumAccuracy == null ? null : Number(minimumAccuracy);
  if (minimum == null || Number.isNaN(minimum)) return "ok";
  return accuracy <= minimum ? "ok" : "low_accuracy";
}

export type RadiusAssessment = "ok" | "warn" | "block" | "unknown";

export function evaluateRadius(
  distanceMeters: number | string | null | undefined,
  allowedRadius: number | string | null | undefined,
  behavior: "warn" | "block" | undefined
): RadiusAssessment {
  if (distanceMeters == null) return "unknown";
  const distance = Number(distanceMeters);
  const allowed = allowedRadius == null ? null : Number(allowedRadius);
  if (allowed == null || Number.isNaN(allowed) || Number.isNaN(distance)) return "ok";
  if (distance <= allowed) return "ok";
  return behavior === "block" ? "block" : "warn";
}

/** Client-side estimate only, for immediate UX feedback before the check-in/out call
 * completes. The backend recalculates and returns the authoritative distance -- this value is
 * always superseded once the visit is refreshed after a successful capture. */
export function estimateHaversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dPhi = toRad(lat2 - lat1);
  const dLambda = toRad(lon2 - lon1);
  const a = Math.sin(dPhi / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLambda / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
