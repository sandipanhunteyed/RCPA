import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import DashboardPage from "@/app/admin/dashboard/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/retailer-visits/VisitsDashboardSummary", () => ({ VisitsDashboardSummary: () => <div>Visits Summary Stub</div> }));

const apiMock = vi.fn().mockResolvedValue([]);
vi.mock("@/lib/api", () => ({ api: (...args: unknown[]) => apiMock(...args) }));

const meMock = vi.fn();
vi.mock("@/lib/auth", () => ({ me: () => meMock() }));

describe("DashboardPage role-awareness", () => {
  it("shows Survey Analytics and both chart instances for Admin", async () => {
    meMock.mockResolvedValue({ id: "u1", company_id: "c1", name: "Admin", email: "a@x.com", role: "admin", permissions: [] });
    renderWithClient(<DashboardPage />);

    expect(await screen.findByText("Visits Summary Stub")).toBeInTheDocument();
    expect(await screen.findByText("Survey Analytics")).toBeInTheDocument();
    expect(screen.getByText("Competitor Pricing Comparison")).toBeInTheDocument();
  });

  it("shows only Team Performance (no Survey Analytics) for Manager", async () => {
    meMock.mockResolvedValue({ id: "u2", company_id: "c1", name: "Manager", email: "m@x.com", role: "manager", permissions: [] });
    renderWithClient(<DashboardPage />);

    expect(await screen.findByText("Visits Summary Stub")).toBeInTheDocument();
    expect(await screen.findByText("Team Performance")).toBeInTheDocument();
    expect(screen.queryByText("Survey Analytics")).not.toBeInTheDocument();
    expect(screen.queryByText("Competitor Pricing Comparison")).not.toBeInTheDocument();
  });

  it("shows only the Visits Summary for Field Staff / MR, no admin or manager-only sections", async () => {
    meMock.mockResolvedValue({ id: "u3", company_id: "c1", name: "Rep", email: "r@x.com", role: "field_staff", permissions: [] });
    renderWithClient(<DashboardPage />);

    expect(await screen.findByText("Visits Summary Stub")).toBeInTheDocument();
    expect(screen.queryByText("Survey Analytics")).not.toBeInTheDocument();
    expect(screen.queryByText("Team Performance")).not.toBeInTheDocument();
  });
});
