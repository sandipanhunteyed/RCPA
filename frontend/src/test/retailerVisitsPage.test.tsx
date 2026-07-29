import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RetailerVisitsPage from "@/app/retailer-visits/page";
import { ApiError } from "@/lib/api";
import { renderWithClient } from "@/test/testUtils";

const fetchVisitsMock = vi.fn();

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

vi.mock("@/lib/retailerVisitApi", () => ({
  fetchRetailerVisits: (...args: unknown[]) => fetchVisitsMock(...args),
  cancelVisit: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 200 }),
    pageUrl: (path: string) => path,
  };
});

// Deliberately non-matching ids/names -- these lists are only used to populate the filter
// dropdowns now, never to resolve a row's display name (that comes straight from the API).
vi.mock("@/lib/visitMasterOptions", () => ({
  useTerritories: () => ({ data: [{ id: "some-other-territory", name: "Wrong Zone" }] }),
  useRetailers: () => ({ data: [{ id: "some-other-retailer", name: "Wrong Pharmacy" }] }),
  useEmployees: () => ({ data: [] }),
}));

vi.mock("@/stores/authStore", () => ({
  useAuthStore: (selector: (state: { user: { id: string; role: string; permissions: string[] } }) => unknown) =>
    selector({ user: { id: "user-1", role: "field_staff", permissions: [] } }),
}));

vi.mock("@/lib/masterRequestsApi", () => ({
  listMyMasterRequests: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 50 }),
  listAdminMasterRequests: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 1 }),
}));

vi.mock("@/lib/systemReadiness", () => ({
  useSystemReadiness: () => ({ isLoading: false, overallReady: true, blockingIssues: [], items: [], warningCount: 0 }),
}));

const sampleVisits = {
  items: [
    {
      id: "visit-1",
      company_id: "company-1",
      visit_reference: "RV-202607-00001",
      retailer_id: "retailer-1",
      territory_id: "territory-1",
      beat_id: null,
      mr_user_id: "user-1",
      visit_date: "2026-07-24",
      status: "draft",
      started_at: null,
      completed_at: null,
      contact_person: null,
      visit_purpose: null,
      remarks: null,
      retailer_distance_meters: null,
      retailer_name: "North Pharmacy",
      territory_name: "North Zone",
      beat_name: null,
      mr_name: "Asha Rao",
      created_at: "2026-07-24T09:00:00Z",
      updated_at: "2026-07-24T09:00:00Z",
    },
  ],
  total: 1,
  page: 1,
  size: 20,
};

describe("RetailerVisitsPage", () => {
  it("renders visits returned from the backend using its query filters", async () => {
    fetchVisitsMock.mockResolvedValue(sampleVisits);
    renderWithClient(<RetailerVisitsPage />);

    // The page renders both a desktop table and a mobile card layout (CSS controls which one is
    // visible), so the reference legitimately appears twice in jsdom.
    await waitFor(() => expect(screen.getAllByText("RV-202607-00001").length).toBeGreaterThan(0));
    expect(fetchVisitsMock).toHaveBeenCalledWith(expect.objectContaining({ page: 1, size: 20 }));
  });

  it("shows retailer/territory/MR names straight from the API response, not from a bulk-fetched master list", async () => {
    // useTerritories/useRetailers/useEmployees are mocked with records whose ids never match
    // this visit -- if the page fell back to resolving names by searching those lists it would
    // render "-" (or "Wrong Zone"/"Wrong Pharmacy") for every column instead of the real names.
    fetchVisitsMock.mockResolvedValue(sampleVisits);
    renderWithClient(<RetailerVisitsPage />);

    await waitFor(() => expect(screen.getAllByText("North Pharmacy").length).toBeGreaterThan(0));
    expect(screen.getAllByText("North Zone").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Asha Rao").length).toBeGreaterThan(0);
  });

  it("re-queries the backend when a filter changes instead of filtering client-side", async () => {
    fetchVisitsMock.mockResolvedValue(sampleVisits);
    renderWithClient(<RetailerVisitsPage />);
    await waitFor(() => expect(fetchVisitsMock).toHaveBeenCalled());

    fetchVisitsMock.mockClear();
    await userEvent.selectOptions(screen.getByLabelText(/filter by status/i), "submitted");

    await waitFor(() => expect(fetchVisitsMock).toHaveBeenCalledWith(expect.objectContaining({ status: "submitted" })));
  });

  it("shows an empty state when there are no matching visits", async () => {
    fetchVisitsMock.mockResolvedValue({ items: [], total: 0, page: 1, size: 20 });
    renderWithClient(<RetailerVisitsPage />);
    await waitFor(() => expect(screen.getByText(/no retailer visits match/i)).toBeInTheDocument());
  });

  it("shows the business dashboard summary and a Continue Draft quick action when the user has a draft visit", async () => {
    fetchVisitsMock.mockImplementation(async (filters: Record<string, unknown>) => {
      if (filters.status === "draft" && filters.size === 1) return { items: [{ id: "draft-visit-1", visit_reference: "RV-202607-00099", status: "draft" }], total: 1, page: 1, size: 1 };
      return { items: [], total: 0, page: 1, size: 20 };
    });
    renderWithClient(<RetailerVisitsPage />);

    expect(await screen.findByText(/continue draft \(rv-202607-00099\)/i)).toBeInTheDocument();
    expect(screen.getByText("Today's Visits")).toBeInTheDocument();
    expect(screen.getByText(/what is this page/i)).toBeInTheDocument();
  });

  it("shows an error state when the backend request fails", async () => {
    fetchVisitsMock.mockRejectedValue(new Error("network error"));
    renderWithClient(<RetailerVisitsPage />);
    await waitFor(() => expect(screen.getByText(/could not load retailer visits/i)).toBeInTheDocument());
  });

  it("shows a distinct 'service unavailable' message for a 404 (e.g. a stale backend without the route registered), not the generic error", async () => {
    fetchVisitsMock.mockRejectedValue(new ApiError(404, "Not Found"));
    renderWithClient(<RetailerVisitsPage />);
    await waitFor(() => expect(screen.getByText(/retailer visit service is unavailable/i)).toBeInTheDocument());
  });

  it("shows a session-expired message for a 401 instead of the generic error", async () => {
    fetchVisitsMock.mockRejectedValue(new ApiError(401, "Unauthorized"));
    renderWithClient(<RetailerVisitsPage />);
    await waitFor(() => expect(screen.getByText(/session has expired/i)).toBeInTheDocument());
  });

  it("logs the raw error to the console without rendering it", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new ApiError(500, "Internal Server Error");
    fetchVisitsMock.mockRejectedValue(error);
    renderWithClient(<RetailerVisitsPage />);
    await waitFor(() => expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("failed to load"), error));
    expect(screen.queryByText(/internal server error/i)).not.toBeInTheDocument();
    consoleSpy.mockRestore();
  });
});
