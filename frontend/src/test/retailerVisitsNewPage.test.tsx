import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import NewRetailerVisitPage from "@/app/retailer-visits/new/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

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

describe("NewRetailerVisitPage", () => {
  it("makes the two-stage workflow explicit: Step 1 of 2, Set Visit Context, and what happens next", () => {
    renderWithClient(<NewRetailerVisitPage />);
    expect(screen.getByText("Step 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Set Visit Context" })).toBeInTheDocument();
    expect(screen.getByText(/gps check-in, product observations, competitor/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create visit & continue/i })).toBeInTheDocument();
    expect(screen.getByText(/what happens next/i)).toBeInTheDocument();
  });
});
