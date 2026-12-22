"use client";

import { useQuery } from "@tanstack/react-query";
import { api, pageUrl } from "@/lib/api";
import { normalizeApiList } from "@/lib/apiListNormalizer";
import type { MasterRecord, Page } from "@/types/master";

/** Generic company-scoped master list fetch, reused for every selector below instead of
 * scattering raw fetch calls across components. */
function useMasterList(endpoint: string, params: Record<string, unknown> = {}, enabled = true) {
  return useQuery({
    queryKey: [endpoint, params],
    queryFn: async () => normalizeApiList<MasterRecord>(await api<Page<MasterRecord>>(pageUrl(endpoint, params as Record<string, string | number | boolean | undefined>))),
    enabled,
  });
}

// Beats and Retailers have no server-side territory/beat query filter (Phase 2's crud_router
// exposes only is_active/search) -- these lists are small per company, so we fetch once and let
// callers filter client-side, matching the spec's "filter by Territory where supported" wording.
export function useTerritories() {
  return useMasterList("/territories", { size: 200 });
}

export function useBeats() {
  return useMasterList("/beats", { size: 200 });
}

export function useRetailers() {
  return useMasterList("/retailers", { size: 200 });
}

export function useChemists() {
  return useMasterList("/retailers/chemists", { size: 200 });
}

export function useStockists() {
  return useMasterList("/retailers/stockists", { size: 200 });
}

export function useProducts() {
  return useMasterList("/products", { size: 200 });
}

export function useCompetitors() {
  return useMasterList("/competitors", { size: 200 });
}

export function useCompanies() {
  return useMasterList("/companies", { size: 200 });
}

export function useRegions() {
  return useMasterList("/regions", { size: 200 });
}

export function useZones() {
  return useMasterList("/zones", { size: 200 });
}

export function useSpecialities() {
  return useMasterList("/specialities", { size: 200 });
}

export function useDegrees() {
  return useMasterList("/degrees", { size: 200 });
}

export function useDivisions() {
  return useMasterList("/divisions", { size: 200 });
}

export function useDesignations() {
  return useMasterList("/designations", { size: 200 });
}

export function useDoctors() {
  return useMasterList("/doctors", { size: 200 });
}

export function useHospitals() {
  return useMasterList("/hospitals", { size: 200 });
}

export function useRetailer(retailerId?: string) {
  return useQuery({
    queryKey: ["retailer", retailerId],
    queryFn: () => api<MasterRecord>(`/retailers/${retailerId}`),
    enabled: Boolean(retailerId),
  });
}

export function useTerritory(territoryId?: string) {
  return useQuery({
    queryKey: ["territory", territoryId],
    queryFn: () => api<MasterRecord>(`/territories/${territoryId}`),
    enabled: Boolean(territoryId),
  });
}

export function useBeat(beatId?: string) {
  return useQuery({
    queryKey: ["beat", beatId],
    queryFn: () => api<MasterRecord>(`/beats/${beatId}`),
    enabled: Boolean(beatId),
  });
}

export function useUserById(userId?: string) {
  return useQuery({
    queryKey: ["user", userId],
    queryFn: () => api<MasterRecord>(`/users/${userId}`),
    enabled: Boolean(userId),
  });
}

/** Practice locations do have a real server-side filter (Phase 1's by-doctor endpoint). */
export function useDoctorPracticeLocations(doctorId?: string) {
  return useQuery({
    queryKey: ["doctor-practice-locations-by-doctor", doctorId],
    queryFn: async () => normalizeApiList<MasterRecord>(await api<Page<MasterRecord>>(pageUrl(`/doctor-practice-locations/by-doctor/${doctorId}`, { size: 200 }))),
    enabled: Boolean(doctorId),
  });
}

export function useEmployees(params: Record<string, unknown> = {}) {
  return useMasterList("/employees", { size: 200, ...params });
}
