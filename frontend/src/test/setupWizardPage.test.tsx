import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import SetupWizardPage from "@/app/admin/setup-wizard/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const readinessMock = vi.fn();
vi.mock("@/lib/systemReadiness", () => ({
  useSystemReadiness: () => readinessMock(),
}));

function readinessItem(key: string, label: string, status: "ready" | "warning" | "missing" | "not_configured", detail = "") {
  return { key, label, status, detail, configureHref: `/admin/masters?master=${key}`, configureLabel: `Configure ${label}`, blocksVisitCreation: false };
}

describe("SetupWizardPage", () => {
  it("shows low completion (only the always-done Company Information step) when nothing else is configured", () => {
    readinessMock.mockReturnValue({
      isLoading: false,
      overallReady: false,
      warningCount: 0,
      blockingIssues: [],
      items: [
        readinessItem("territories", "Territories", "missing"),
        readinessItem("beats", "Beats", "warning"),
        readinessItem("retailers", "Retailers", "missing"),
        readinessItem("doctors", "Doctors", "warning"),
        readinessItem("products", "Products", "missing"),
        readinessItem("competitors", "Competitors", "warning"),
        readinessItem("visit_template", "Default Visit Template", "missing"),
        readinessItem("active_products", "Active Products", "not_configured"),
        readinessItem("users", "Users", "warning"),
      ],
    });

    renderWithClient(<SetupWizardPage />);
    expect(screen.getByText("9%")).toBeInTheDocument();
    expect(screen.getByText(/setup is not complete/i)).toBeInTheDocument();
    expect(screen.getAllByText("Pending").length).toBeGreaterThan(0);
    // Company Information is always considered done (the tenant company already exists).
    expect(screen.getAllByText("Done").length).toBe(1);
  });

  it("reaches 100% and marks every step Done once the system is fully ready", () => {
    readinessMock.mockReturnValue({
      isLoading: false,
      overallReady: true,
      warningCount: 0,
      blockingIssues: [],
      items: [
        readinessItem("territories", "Territories", "ready", "5 territories"),
        readinessItem("beats", "Beats", "ready", "3 beats"),
        readinessItem("retailers", "Retailers", "ready", "10 retailers"),
        readinessItem("doctors", "Doctors", "ready", "20 doctors"),
        readinessItem("products", "Products", "ready", "12 products"),
        readinessItem("competitors", "Competitors", "ready", "4 competitors"),
        readinessItem("visit_template", "Default Visit Template", "ready", "Configured"),
        readinessItem("active_products", "Active Products", "ready", "12 active products"),
        readinessItem("users", "Users", "ready", "5 users"),
      ],
    });

    renderWithClient(<SetupWizardPage />);
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.queryByText(/setup is not complete/i)).not.toBeInTheDocument();
    expect(screen.getAllByText("Done").length).toBe(11); // 8 mapped steps + Users + Company Information + Ready
  });
});
