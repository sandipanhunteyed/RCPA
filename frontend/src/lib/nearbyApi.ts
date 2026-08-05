import { api, pageUrl } from "@/lib/api";
import type {
  GeofenceValidateRequest,
  GeofenceValidateResponse,
  LocationIntelligenceSettings,
  LocationIntelligenceSettingsUpdate,
  NearbyQueryParams,
  NearbyRecommendationResponse,
} from "@/types/nearby";

export function fetchNearbyRecommendations(params: NearbyQueryParams) {
  return api<NearbyRecommendationResponse>(
    pageUrl("/nearby/recommendations", {
      latitude: params.latitude,
      longitude: params.longitude,
      accuracy_meters: params.accuracy_meters,
      radius_meters: params.radius_meters,
      entity_type: params.entity_type,
      territory_id: params.territory_id,
      beat_id: params.beat_id,
      include_visited_today: params.include_visited_today,
      available_now_only: params.available_now_only,
      limit: params.limit,
    }),
  );
}

export function validateGeofenceArrival(payload: GeofenceValidateRequest) {
  return api<GeofenceValidateResponse>("/geofence/validate-arrival", { method: "POST", body: JSON.stringify(payload) });
}

export function fetchLocationIntelligenceSettings() {
  return api<LocationIntelligenceSettings>("/location-intelligence/settings");
}

export function updateLocationIntelligenceSettings(payload: LocationIntelligenceSettingsUpdate) {
  return api<LocationIntelligenceSettings>("/location-intelligence/settings", { method: "PUT", body: JSON.stringify(payload) });
}
