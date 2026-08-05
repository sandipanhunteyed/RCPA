export type NearbyEntityType = "retailer" | "doctor_practice_location";

export type NearbyItem = {
  entity_type: NearbyEntityType;
  entity_id: string;
  name: string;
  subtitle: string | null;
  latitude: number;
  longitude: number;
  distance_meters: number;
  geofence_radius_meters: number | null;
  inside_geofence: boolean;
  territory_id: string | null;
  territory_name: string | null;
  beat_id: string | null;
  beat_name: string | null;
  visited_today: boolean;
  last_visit_at: string | null;
  followup_due: boolean;
  pending_order_followup: boolean;
  recommendation_reason: string;
  can_start_retailer_visit: boolean;
  doctor_id: string | null;
  doctor_name: string | null;
  available_now: boolean | null;
  next_schedule_text: string | null;
  debug_score: number | null;
};

export type NearbySearchMeta = {
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  radius_meters: number;
};

export type NearbySummary = {
  retailers: number;
  doctor_practice_locations: number;
  visited_today: number;
  available_doctors_now: number;
};

export type NearbyRecommendationResponse = {
  generated_at: string;
  search: NearbySearchMeta;
  summary: NearbySummary;
  warnings: string[];
  items: NearbyItem[];
};

export type NearbyQueryParams = {
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  radius_meters?: number;
  entity_type?: "all" | "retailer" | "doctor";
  territory_id?: string;
  beat_id?: string;
  include_visited_today?: boolean;
  available_now_only?: boolean;
  limit?: number;
};

export type GeofenceValidateRequest = {
  entity_type: NearbyEntityType;
  entity_id: string;
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  permission_state: "granted" | "denied" | "unavailable" | "prompt";
};

export type GeofenceValidateResponse = {
  entity_type: NearbyEntityType;
  entity_id: string;
  distance_meters: number;
  allowed_radius_meters: number;
  inside_geofence: boolean;
  accuracy_acceptable: boolean;
  can_check_in: boolean;
  warning: string | null;
};

export type LocationIntelligenceSettings = {
  id: string;
  company_id: string;
  nearby_suggestions_enabled: boolean;
  default_search_radius_meters: number;
  maximum_search_radius_meters: number;
  maximum_result_count: number;
  default_retailer_geofence_radius_meters: number;
  default_doctor_geofence_radius_meters: number;
  minimum_acceptable_accuracy_meters: number;
  include_visited_today: boolean;
  prioritize_unvisited: boolean;
  prioritize_doctor_schedule: boolean;
  prioritize_due_followups: boolean;
  prioritize_pending_order_followups: boolean;
  allow_unverified_locations: boolean;
  recommendation_refresh_distance_meters: number;
  notification_cooldown_minutes: number;
  background_suggestions_enabled: boolean;
  postgis_enabled: boolean;
  distance_calculation_mode: string;
};

export type LocationIntelligenceSettingsUpdate = Partial<
  Omit<LocationIntelligenceSettings, "id" | "company_id" | "background_suggestions_enabled" | "postgis_enabled" | "distance_calculation_mode">
>;
