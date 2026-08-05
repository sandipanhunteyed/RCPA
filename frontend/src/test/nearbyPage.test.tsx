import { describe, expect, it, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import NearbyPage from "@/app/nearby/page";
import { GeoCaptureError, geoErrorMessage } from "@/lib/geo";
import { renderWithClient } from "@/test/testUtils";
import type { NearbyItem, NearbyRecommendationResponse } from "@/types/nearby";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

vi.mock("@/lib/visitMasterOptions", () => ({
  useTerritories: () => ({ data: [{ id: "t-1", name: "Kolkata North", area: "Kolkata North" }] }),
  useBeats: () => ({ data: [{ id: "b-1", name: "Shyambazar Beat" }] }),
}));

const captureLocationMock = vi.fn();
vi.mock("@/lib/geo", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/geo")>();
  return { ...actual, captureLocation: () => captureLocationMock() };
});

const fetchNearbyMock = vi.fn();
vi.mock("@/lib/nearbyApi", () => ({ fetchNearbyRecommendations: (...args: unknown[]) => fetchNearbyMock(...args) }));

const openExternalNavigationMock = vi.fn();
vi.mock("@/lib/mapsNavigation", () => ({ openExternalNavigation: (...args: unknown[]) => openExternalNavigationMock(...args) }));

function retailerItem(overrides: Partial<NearbyItem> = {}): NearbyItem {
  return {
    entity_type: "retailer",
    entity_id: "retailer-1",
    name: "City Care Medical Store",
    subtitle: "Shyambazar Beat",
    latitude: 22.596, longitude: 88.3699,
    distance_meters: 180,
    geofence_radius_meters: 150,
    inside_geofence: false,
    territory_id: "t-1", territory_name: "Kolkata North",
    beat_id: "b-1", beat_name: "Shyambazar Beat",
    visited_today: false,
    last_visit_at: null,
    followup_due: false,
    pending_order_followup: false,
    recommendation_reason: "Nearby assigned retailer not visited today",
    can_start_retailer_visit: true,
    doctor_id: null, doctor_name: null, available_now: null, next_schedule_text: null, debug_score: null,
    ...overrides,
  };
}

function doctorItem(overrides: Partial<NearbyItem> = {}): NearbyItem {
  return {
    entity_type: "doctor_practice_location",
    entity_id: "loc-1",
    name: "City Care Clinic",
    subtitle: "Available 10:00 AM–12:00 PM",
    latitude: 22.596, longitude: 88.3699,
    distance_meters: 420,
    geofence_radius_meters: 150,
    inside_geofence: false,
    territory_id: "t-1", territory_name: "Kolkata North",
    beat_id: null, beat_name: null,
    visited_today: false,
    last_visit_at: null,
    followup_due: false,
    pending_order_followup: false,
    recommendation_reason: "Doctor is scheduled at this nearby location",
    can_start_retailer_visit: false,
    doctor_id: "doctor-1", doctor_name: "Dr Ananya Sharma",
    available_now: true, next_schedule_text: "Today, 10:00 AM–12:00 PM", debug_score: null,
    ...overrides,
  };
}

function response(items: NearbyItem[], overrides: Partial<NearbyRecommendationResponse> = {}): NearbyRecommendationResponse {
  return {
    generated_at: "2026-08-05T10:00:00Z",
    search: { latitude: 22.5958, longitude: 88.3697, accuracy_meters: 10, radius_meters: 3000 },
    summary: { retailers: items.filter((i) => i.entity_type === "retailer").length, doctor_practice_locations: items.filter((i) => i.entity_type === "doctor_practice_location").length, visited_today: 0, available_doctors_now: 0 },
    warnings: [],
    items,
    ...overrides,
  };
}

beforeEach(() => {
  captureLocationMock.mockReset();
  fetchNearbyMock.mockReset();
  openExternalNavigationMock.mockReset();
});

describe("NearbyPage GPS states", () => {
  it("starts in the idle prompt state without requesting location automatically", () => {
    renderWithClient(<NearbyPage />);
    expect(screen.getByText(/turn on location to see what's nearby/i)).toBeInTheDocument();
    expect(captureLocationMock).not.toHaveBeenCalled();
  });

  it("shows the denied state with a retry when permission is denied", async () => {
    const user = userEvent.setup();
    captureLocationMock.mockRejectedValue(new GeoCaptureError("denied", geoErrorMessage("denied")));
    renderWithClient(<NearbyPage />);
    await user.click(screen.getByRole("button", { name: /use current location/i }));
    expect(await screen.findByText(/location permission denied/i)).toBeInTheDocument();
  });

  it("shows the unavailable state when the device can't determine a location", async () => {
    const user = userEvent.setup();
    captureLocationMock.mockRejectedValue(new GeoCaptureError("unavailable", geoErrorMessage("unavailable")));
    renderWithClient(<NearbyPage />);
    await user.click(screen.getByRole("button", { name: /use current location/i }));
    expect(await screen.findByText(/location unavailable/i)).toBeInTheDocument();
  });

  it("loads recommendations once GPS is granted", async () => {
    const user = userEvent.setup();
    captureLocationMock.mockResolvedValue({ latitude: 22.5958, longitude: 88.3697, accuracy: 10, permissionState: "granted" });
    fetchNearbyMock.mockResolvedValue(response([retailerItem()]));
    renderWithClient(<NearbyPage />);
    await user.click(screen.getByRole("button", { name: /use current location/i }));
    expect(await screen.findByText("City Care Medical Store")).toBeInTheDocument();
    expect(fetchNearbyMock).toHaveBeenCalledWith(expect.objectContaining({ latitude: 22.5958, longitude: 88.3697, accuracy_meters: 10 }));
  });
});

describe("NearbyPage results", () => {
  async function renderReady(items: NearbyItem[], responseOverrides: Partial<NearbyRecommendationResponse> = {}) {
    const user = userEvent.setup();
    captureLocationMock.mockResolvedValue({ latitude: 22.5958, longitude: 88.3697, accuracy: 10, permissionState: "granted" });
    fetchNearbyMock.mockResolvedValue(response(items, responseOverrides));
    renderWithClient(<NearbyPage />);
    await user.click(screen.getByRole("button", { name: /use current location/i }));
    return user;
  }

  it("renders a retailer card with distance, reason and actions", async () => {
    await renderReady([retailerItem()]);
    await screen.findByText("City Care Medical Store");
    expect(screen.getByText("180 m")).toBeInTheDocument();
    expect(screen.getByText("Nearby assigned retailer not visited today")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /start visit/i })).toHaveAttribute("href", "/retailer-visits/new?retailer_id=retailer-1");
  });

  it("renders a doctor practice location card with availability and schedule", async () => {
    await renderReady([doctorItem()]);
    await screen.findByText("Dr Ananya Sharma");
    expect(screen.getByText("City Care Clinic")).toBeInTheDocument();
    expect(screen.getByText("Available now")).toBeInTheDocument();
    expect(screen.getByText(/10:00 AM/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /start visit/i })).not.toBeInTheDocument();
  });

  it("shows a low-accuracy warning banner returned by the API", async () => {
    await renderReady([retailerItem()], { warnings: ["GPS accuracy (150m) is worse than the recommended 100m -- distances may be imprecise."] });
    expect(await screen.findByText(/worse than the recommended 100m/i)).toBeInTheDocument();
  });

  it("shows an empty state when there are no nearby results", async () => {
    await renderReady([]);
    expect(await screen.findByText(/no nearby assigned locations found/i)).toBeInTheDocument();
  });

  it("shows an error state with retry when the API call fails", async () => {
    const user = userEvent.setup();
    captureLocationMock.mockResolvedValue({ latitude: 22.5958, longitude: 88.3697, accuracy: 10, permissionState: "granted" });
    fetchNearbyMock.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(response([retailerItem()]));
    renderWithClient(<NearbyPage />);
    await user.click(screen.getByRole("button", { name: /use current location/i }));
    expect(await screen.findByText(/could not load nearby recommendations/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("City Care Medical Store")).toBeInTheDocument();
  });

  it("filters to only doctors when the Doctors tab is selected", async () => {
    const user = await renderReady([retailerItem(), doctorItem()]);
    await screen.findByText("City Care Medical Store");
    await user.click(screen.getByRole("tab", { name: "Doctors" }));
    expect(screen.queryByText("City Care Medical Store")).not.toBeInTheDocument();
    expect(screen.getByText("Dr Ananya Sharma")).toBeInTheDocument();
  });

  it("re-requests with a new radius when the radius selector changes", async () => {
    const user = await renderReady([retailerItem()]);
    await screen.findByText("City Care Medical Store");
    fetchNearbyMock.mockClear();
    await user.selectOptions(screen.getByLabelText("Radius"), "5000");
    await waitFor(() => expect(fetchNearbyMock).toHaveBeenCalledWith(expect.objectContaining({ radius_meters: 5000 })));
  });

  it("refetches recommendations when Refresh is clicked", async () => {
    const user = await renderReady([retailerItem()]);
    await screen.findByText("City Care Medical Store");
    fetchNearbyMock.mockClear();
    await user.click(screen.getByRole("button", { name: /^refresh$/i }));
    await waitFor(() => expect(fetchNearbyMock).toHaveBeenCalledTimes(1));
  });

  it("confirms before opening external navigation and never navigates without confirmation", async () => {
    const user = await renderReady([retailerItem()]);
    await screen.findByText("City Care Medical Store");
    await user.click(screen.getByRole("button", { name: /navigate/i }));
    expect(await screen.findByText(/open external maps app/i)).toBeInTheDocument();
    expect(openExternalNavigationMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /open maps/i }));
    expect(openExternalNavigationMock).toHaveBeenCalledWith(22.596, 88.3699);
  });
});
