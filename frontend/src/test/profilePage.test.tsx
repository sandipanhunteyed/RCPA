import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import ProfilePage from "@/app/profile/page";
import { renderWithClient } from "@/test/testUtils";

const apiMock = vi.fn();

vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
  pageUrl: (path: string, params: Record<string, unknown> = {}) => `${path}?${new URLSearchParams(params as Record<string, string>).toString()}`,
}));

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

vi.mock("@/lib/visitMasterOptions", () => ({
  useRetailers: () => ({ data: [{ id: "ret-1", name: "City Pharmacy" }] }),
  useTerritory: () => ({ data: { id: "terr-1", name: "North Zone" }, isLoading: false, isError: false }),
}));

function mockRoutes() {
  apiMock.mockImplementation((path: string) => {
    if (path === "/auth/me") return Promise.resolve({ id: "user-1", company_id: "co-1", name: "Asha Rao", email: "asha@example.com", role: "field_staff", permissions: [] });
    if (path === "/users/user-1") return Promise.resolve({ id: "user-1", name: "Asha Rao", email: "asha@example.com", phone: "9999999999", role_id: "role-1", territory_id: "terr-1", manager_id: "mgr-1", is_active: true });
    if (path === "/users/mgr-1") return Promise.resolve({ id: "mgr-1", name: "Manager One", email: "mgr@example.com", is_active: true });
    if (path === "/roles/role-1") return Promise.resolve({ id: "role-1", name: "Field Staff/MR", code: "field_staff", is_active: true });
    if (path === "/roles/role-1/permissions") return Promise.resolve([{ id: "perm-1", code: "retailers.view", description: "" }]);
    if (path.startsWith("/retailer-visits?")) {
      if (path.includes("status=submitted")) return Promise.resolve({ items: [], total: 3, page: 1, size: 1 });
      if (path.includes("status=draft")) return Promise.resolve({ items: [], total: 1, page: 1, size: 1 });
      if (path.includes("status=cancelled")) return Promise.resolve({ items: [], total: 0, page: 1, size: 1 });
      return Promise.resolve({ items: [{ id: "v1", retailer_id: "ret-1" }, { id: "v2", retailer_id: "ret-1" }], total: 5, page: 1, size: 100 });
    }
    return Promise.resolve({});
  });
}

describe("ProfilePage", () => {
  it("shows Employee, Reporting Structure, Territory, Beat, Assigned Retailers, Performance and Permissions sections with real data", async () => {
    mockRoutes();
    renderWithClient(<ProfilePage />);

    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
    expect(screen.getByText("asha@example.com")).toBeInTheDocument();

    expect(await screen.findByText("Manager One")).toBeInTheDocument();
    expect(await screen.findByText("North Zone")).toBeInTheDocument();
    expect(screen.getByText(/beat-level assignment isn.t tracked/i)).toBeInTheDocument();

    expect(await screen.findByText("City Pharmacy")).toBeInTheDocument();
    expect(screen.getByText("2 visits")).toBeInTheDocument();

    expect(await screen.findByText("5")).toBeInTheDocument(); // total visits
    expect(screen.getByText("3")).toBeInTheDocument(); // submitted

    expect(await screen.findByText("Retailers")).toBeInTheDocument();
    expect(screen.getByText("View")).toBeInTheDocument();
  });
});
