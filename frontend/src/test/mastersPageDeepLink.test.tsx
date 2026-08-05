import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MastersPage from "@/app/admin/masters/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/masters/MasterImportDialog", () => ({ MasterImportDialog: () => null }));
vi.mock("@/components/masters/MasterDataTable", () => ({ MasterDataTable: () => <div data-testid="master-data-table" /> }));
vi.mock("@/components/masters/MasterEditDrawer", () => ({ MasterEditDrawer: () => null }));
vi.mock("@/lib/masterRelationRegistry", () => ({ getMasterRelationConfig: () => ({ endpoint: "/x" }) }));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 50 }),
    downloadMasterFile: vi.fn(),
  };
});

let searchParamValue = "";
const routerReplaceMock = vi.fn();
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamValue),
  usePathname: () => "/admin/masters",
  useRouter: () => ({ replace: routerReplaceMock }),
}));

function activeMasterLabel() {
  return screen.getByText("Active master").parentElement?.textContent ?? "";
}

describe("MastersPage deep-linking", () => {
  it("defaults to Products when no ?master= param is present", async () => {
    searchParamValue = "";
    renderWithClient(<MastersPage />);
    await screen.findByText("Active master");
    expect(activeMasterLabel()).toContain("Product");
  });

  it("opens directly to the requested master when linked with ?master=territories", async () => {
    searchParamValue = "master=territories";
    renderWithClient(<MastersPage />);
    await screen.findByText("Active master");
    expect(activeMasterLabel()).toContain("Territory");
  });

  it("falls back to Products for an unrecognized ?master= value instead of crashing", async () => {
    searchParamValue = "master=not-a-real-master";
    renderWithClient(<MastersPage />);
    await screen.findByText("Active master");
    expect(activeMasterLabel()).toContain("Product");
  });

  it("switches the active master when the ?master= query changes without the page remounting (sidebar navigation)", async () => {
    searchParamValue = "master=territories";
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <MastersPage />
      </QueryClientProvider>,
    );
    await screen.findByText("Active master");
    expect(activeMasterLabel()).toContain("Territory");

    searchParamValue = "master=hospitals";
    rerender(
      <QueryClientProvider client={client}>
        <MastersPage />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(activeMasterLabel()).toContain("Hospital"));
  });

  it("updates the URL when a master is picked from the switcher", async () => {
    searchParamValue = "master=territories";
    renderWithClient(<MastersPage />);
    await screen.findByText("Active master");

    // Doctors lives in the Medical category, not the Field Network category "Territories"
    // opens into -- search jumps across categories instead of requiring a tab switch first.
    await userEvent.type(screen.getByLabelText("Search masters"), "doctor");
    await userEvent.click(screen.getByRole("button", { name: /doctor/i }));

    expect(routerReplaceMock).toHaveBeenCalledWith("/admin/masters?master=doctors", { scroll: false });
  });
});
