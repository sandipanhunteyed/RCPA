import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import ReportsPage from "@/app/reports/page";
import { renderWithClient } from "@/test/testUtils";

let searchParamValue = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamValue),
}));

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const apiMock = vi.fn();
vi.mock("@/lib/api", () => ({ api: (...args: unknown[]) => apiMock(...args) }));

const CATALOG = [
  { key: "survey_entry_summary", title: "Survey Entry Summary", description: "d", category: "Survey Reports", required_permission: "reports.view", available_filters: [], supported_exports: ["csv"] },
];

describe("Reports page category filter", () => {
  it("shows every category grouped when no ?category= param is present", async () => {
    searchParamValue = "";
    apiMock.mockResolvedValue(CATALOG);
    renderWithClient(<ReportsPage />);

    expect(await screen.findByText("Survey Reports")).toBeInTheDocument();
    expect(screen.getByText("Survey Entry Summary")).toBeInTheDocument();
  });

  it("filters to just the requested category when it has real reports", async () => {
    searchParamValue = "category=Survey+Reports";
    apiMock.mockResolvedValue(CATALOG);
    renderWithClient(<ReportsPage />);

    expect(await screen.findByText("Survey Entry Summary")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view all reports/i })).toBeInTheDocument();
  });

  it("shows an honest not-available state instead of hiding the category when it has zero real reports", async () => {
    searchParamValue = "category=Retailer+Visit+Reports";
    apiMock.mockResolvedValue(CATALOG);
    renderWithClient(<ReportsPage />);

    expect(await screen.findByText(/retailer visit reports isn.t available yet/i)).toBeInTheDocument();
    expect(screen.getByText(/no reports have been published in this category yet/i)).toBeInTheDocument();
  });
});
