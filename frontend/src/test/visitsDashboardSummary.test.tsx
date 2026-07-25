import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { VisitsDashboardSummary } from "@/components/retailer-visits/VisitsDashboardSummary";
import { renderWithClient } from "@/test/testUtils";
import type { UserMe } from "@/types/auth";

const fetchVisitsMock = vi.fn();
vi.mock("@/lib/retailerVisitApi", () => ({
  fetchRetailerVisits: (...args: unknown[]) => fetchVisitsMock(...args),
}));

const listMyMasterRequestsMock = vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 50 });
const listAdminMasterRequestsMock = vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 1 });
vi.mock("@/lib/masterRequestsApi", () => ({
  listMyMasterRequests: (...args: unknown[]) => listMyMasterRequestsMock(...args),
  listAdminMasterRequests: (...args: unknown[]) => listAdminMasterRequestsMock(...args),
}));

const readinessMock = vi.fn();
vi.mock("@/lib/systemReadiness", () => ({
  useSystemReadiness: () => readinessMock(),
}));

function fieldStaffUser(): UserMe {
  return { id: "user-1", company_id: "company-1", name: "Field Rep", email: "rep@example.com", role: "field_staff", permissions: [] };
}
function adminUser(): UserMe {
  return { id: "user-2", company_id: "company-1", name: "Admin", email: "admin@example.com", role: "admin", permissions: ["master_requests.review"] };
}

describe("VisitsDashboardSummary", () => {
  it("shows visit counts computed from existing endpoint totals, not a fabricated metric", async () => {
    fetchVisitsMock.mockImplementation(async (filters: Record<string, unknown>) => {
      if (filters.status === "draft") return { items: [], total: 2, page: 1, size: 1 };
      if (filters.status === "checked_in") return { items: [], total: 1, page: 1, size: 1 };
      if (filters.status === "in_progress") return { items: [], total: 3, page: 1, size: 1 };
      if (filters.status === "cancelled") return { items: [], total: 0, page: 1, size: 1 };
      if (filters.status === "submitted" && filters.visit_date_from) return { items: [], total: 0, page: 1, size: 1 };
      if (filters.visit_date_from) return { items: [{ id: "v1", status: "checked_in", retailer_distance_meters: 12 }], total: 1, page: 1, size: 100 };
      return { items: [], total: 0, page: 1, size: 1 };
    });
    readinessMock.mockReturnValue({ isLoading: false, overallReady: true, blockingIssues: [], items: [], warningCount: 0 });

    renderWithClient(<VisitsDashboardSummary user={fieldStaffUser()} />);

    expect(await screen.findByText("2")).toBeInTheDocument(); // Draft Visits
    await waitFor(() => expect(screen.getByText("4")).toBeInTheDocument()); // In Progress = checked_in(1) + in_progress(3)
    await waitFor(() => expect(screen.getByText("100%")).toBeInTheDocument()); // GPS compliance: 1/1 today visits has a distance reading
  });

  it("shows a configuration-warning banner and Setup/Readiness links for admins when the system isn't ready", async () => {
    fetchVisitsMock.mockResolvedValue({ items: [], total: 0, page: 1, size: 1 });
    readinessMock.mockReturnValue({
      isLoading: false,
      overallReady: false,
      blockingIssues: [{ key: "visit_template", label: "Default Visit Template" }],
      items: [],
      warningCount: 1,
    });

    renderWithClient(<VisitsDashboardSummary user={adminUser()} />);

    expect(await screen.findByText(/configuration incomplete/i)).toBeInTheDocument();
    expect(screen.getByText(/default visit template/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /setup wizard/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /system readiness/i })).toBeInTheDocument();
  });

  it("does not show the admin configuration-warning banner or setup links for a field staff user", async () => {
    fetchVisitsMock.mockResolvedValue({ items: [], total: 0, page: 1, size: 1 });
    readinessMock.mockReturnValue({ isLoading: false, overallReady: false, blockingIssues: [{ key: "visit_template", label: "Default Visit Template" }], items: [], warningCount: 1 });

    renderWithClient(<VisitsDashboardSummary user={fieldStaffUser()} />);
    await waitFor(() => expect(screen.getByText("Today's Visits")).toBeInTheDocument());

    expect(screen.queryByText(/configuration incomplete/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /setup wizard/i })).not.toBeInTheDocument();
  });
});
