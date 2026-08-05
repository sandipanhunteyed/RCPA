import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import NewRetailerVisitPage from "@/app/retailer-visits/new/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

vi.mock("@/lib/retailerVisitApi", () => ({ createRetailerVisit: vi.fn() }));

vi.mock("@/stores/authStore", () => ({
  useAuthStore: (selector: (state: { user: { id: string; name: string; role: string } }) => unknown) => selector({ user: { id: "user-1", name: "Field Rep", role: "field_staff" } }),
}));

vi.mock("@/lib/visitMasterOptions", () => ({
  useTerritories: () => ({ data: [] }),
  useBeats: () => ({ data: [] }),
  useRetailers: () => ({ data: [] }),
  useEmployees: () => ({ data: [] }),
}));

const canCreateVisitMock = vi.fn();
vi.mock("@/lib/systemReadiness", () => ({
  useCanCreateVisit: () => canCreateVisitMock(),
  readinessIcon: (status: string) => ({ ready: "✔", warning: "⚠", missing: "❌", not_configured: "❌" }[status] ?? "?"),
}));

describe("NewRetailerVisitPage", () => {
  it("makes the two-stage workflow explicit: Step 1 of 2, Set Visit Context, and what happens next", () => {
    canCreateVisitMock.mockReturnValue({ isLoading: false, canCreate: true, blockingIssues: [] });
    renderWithClient(<NewRetailerVisitPage />);
    expect(screen.getByText("Step 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Set Visit Context" })).toBeInTheDocument();
    expect(screen.getByText(/gps check-in, product observations, competitor/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create visit & continue/i })).toBeInTheDocument();
    expect(screen.getByText(/what happens next/i)).toBeInTheDocument();
  });

  it("blocks visit creation and explains exactly why when required configuration is missing, instead of a generic error", () => {
    canCreateVisitMock.mockReturnValue({
      isLoading: false,
      canCreate: false,
      blockingIssues: [
        { key: "visit_template", label: "Default Visit Template", status: "missing", detail: "No active default Visit Template exists", configureHref: "/admin/visit-templates", configureLabel: "Configure Template", blocksVisitCreation: true },
      ],
    });
    renderWithClient(<NewRetailerVisitPage />);

    expect(screen.getByText(/retailer visits cannot be created yet/i)).toBeInTheDocument();
    expect(screen.getByText("No active default Visit Template exists")).toBeInTheDocument();
    expect(screen.getByText("Configure Template")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /create visit & continue/i })).not.toBeInTheDocument();
  });

  it("shows a loading state while readiness is still being checked, not the form or the blocked message", () => {
    canCreateVisitMock.mockReturnValue({ isLoading: true, canCreate: false, blockingIssues: [] });
    renderWithClient(<NewRetailerVisitPage />);

    expect(screen.getByText(/checking that the system is ready/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /create visit & continue/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/retailer visits cannot be created yet/i)).not.toBeInTheDocument();
  });
});
