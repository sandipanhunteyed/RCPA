import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { ThemeProvider } from "@/lib/theme";
import type { UserMe } from "@/types/auth";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: vi.fn().mockResolvedValue({ count: 0, items: [], total: 0, page: 1, size: 5 }) };
});

const meMock = vi.fn();
vi.mock("@/lib/auth", () => ({ me: () => meMock(), logout: vi.fn() }));

let pathname = "/admin/dashboard";
let search = "";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

function renderShell() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <AppShell>
          <div>Page content</div>
        </AppShell>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

function baseUser(overrides: Partial<UserMe>): UserMe {
  return { id: "u1", company_id: "c1", name: "Test User", email: "t@x.com", role: "admin", permissions: [], ...overrides };
}

beforeEach(() => {
  pathname = "/admin/dashboard";
  search = "";
  window.localStorage.clear();
  meMock.mockReset();
});

describe("AppShell role-based navigation", () => {
  it("hides admin-only groups (Administration, Configuration) for a field_staff user", async () => {
    meMock.mockResolvedValue(baseUser({ role: "field_staff", permissions: [] }));
    renderShell();
    await screen.findByText("Retailer Visits");
    expect(screen.queryByText("Roles & Permissions")).not.toBeInTheDocument();
    expect(screen.queryByText("Setup Wizard")).not.toBeInTheDocument();
    expect(screen.queryByText("Territories")).not.toBeInTheDocument();
  });

  it("shows admin-only groups for an admin user", async () => {
    meMock.mockResolvedValue(baseUser({ role: "admin", permissions: [] }));
    renderShell();
    await screen.findByText("Roles & Permissions");
    expect(screen.getByText("Setup Wizard")).toBeInTheDocument();
    expect(screen.getByText("Territories")).toBeInTheDocument();
  });

  it("shows a permission-gated item (Orders) only when the user has the orders.view permission", async () => {
    meMock.mockResolvedValue(baseUser({ role: "field_staff", permissions: [] }));
    const { unmount } = renderShell();
    await screen.findByText("Retailer Visits");
    expect(screen.queryByText("Orders")).not.toBeInTheDocument();
    unmount();

    meMock.mockResolvedValue(baseUser({ role: "field_staff", permissions: ["orders.view"] }));
    renderShell();
    await screen.findByText("Retailer Visits");
    expect(screen.getAllByText("Orders").length).toBeGreaterThan(0);
  });
});

describe("AppShell breadcrumb resolution against query-param routes", () => {
  it("resolves the CRM Data / Retailers breadcrumb instead of falling back to Workspace", async () => {
    pathname = "/admin/masters";
    search = "master=retailers";
    meMock.mockResolvedValue(baseUser({ role: "admin" }));
    renderShell();
    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Retailers");
    expect(screen.queryByText("Workspace")).not.toBeInTheDocument();
  });

  it("falls back to Workspace only for a genuinely unmatched route", async () => {
    pathname = "/some/unknown/route";
    search = "";
    meMock.mockResolvedValue(baseUser({ role: "admin" }));
    renderShell();
    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Workspace");
  });
});

describe("AppShell mobile bottom navigation", () => {
  it("shows an Orders tab for a user with orders.view permission", async () => {
    meMock.mockResolvedValue(baseUser({ role: "field_staff", permissions: ["orders.view"] }));
    renderShell();
    await screen.findByText("Retailer Visits");
    const nav = document.querySelector("nav.lg\\:hidden");
    expect(nav).toBeTruthy();
    expect(within(nav as HTMLElement).getByText("Orders")).toBeInTheDocument();
  });

  it("falls back to a Requests tab when the user can only create/review master requests", async () => {
    meMock.mockResolvedValue(baseUser({ role: "field_staff", permissions: ["master_requests.create"] }));
    renderShell();
    await screen.findByText("Retailer Visits");
    const nav = document.querySelector("nav.lg\\:hidden");
    expect(within(nav as HTMLElement).getByText("Requests")).toBeInTheDocument();
    expect(within(nav as HTMLElement).queryByText("Orders")).not.toBeInTheDocument();
  });
});

describe("AppShell collapsible nav groups", () => {
  it("collapses a group on click and persists the collapsed state to localStorage", async () => {
    const user = userEvent.setup();
    meMock.mockResolvedValue(baseUser({ role: "admin" }));
    renderShell();
    await screen.findByText("Roles & Permissions");

    await user.click(screen.getByRole("button", { name: /Administration/i }));
    expect(screen.queryByText("Roles & Permissions")).not.toBeInTheDocument();

    const stored = JSON.parse(window.localStorage.getItem("rcpa-nav-expanded-groups") ?? "[]");
    expect(stored).not.toContain("Administration");
  });
});
