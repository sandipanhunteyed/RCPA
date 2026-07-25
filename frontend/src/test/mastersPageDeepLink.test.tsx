import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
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
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamValue),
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
});
