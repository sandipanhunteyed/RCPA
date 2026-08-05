/** Standard maps deep link -- works on desktop browsers (opens Google Maps web) and on mobile
 * browsers (the OS offers to hand off to an installed maps app), with no paid map SDK. */
export function externalMapsUrl(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
}

/** Opens the maps URL in a new tab -- callers are expected to confirm with the user first
 * (rule: "Use a clear confirmation if leaving the application") rather than call this directly
 * from a bare click handler. */
export function openExternalNavigation(latitude: number, longitude: number): void {
  window.open(externalMapsUrl(latitude, longitude), "_blank", "noopener,noreferrer");
}
