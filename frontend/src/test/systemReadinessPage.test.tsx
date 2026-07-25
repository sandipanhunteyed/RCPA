import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import SystemReadinessPage from "@/app/admin/system-readiness/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const readinessMock = vi.fn();
vi.mock("@/lib/systemReadiness", () => ({
  useSystemReadiness: () => readinessMock(),
  readinessIcon: (status: string) => ({ ready: "✔", warning: "⚠", missing: "❌", not_configured: "❌" })[status] ?? "?",
}));

function item(key: string, label: string, status: "ready" | "warning" | "missing" | "not_configured", detail: string, blocks = false) {
  return { key, label, status, detail, configureHref: `/admin/masters?master=${key}`, configureLabel: `Configure ${label}`, blocksVisitCreation: blocks };
}

describe("SystemReadinessPage", () => {
  it("shows a System Ready badge and no blocking-issues banner when everything required is in place", () => {
    readinessMock.mockReturnValue({
      isLoading: false,
      overallReady: true,
      blockingIssues: [],
      warningCount: 0,
      items: [item("visit_template", "Default Visit Template", "ready", "\"Default\" is active and default", true), item("beats", "Beats", "warning", "No Beats configured")],
    });

    renderWithClient(<SystemReadinessPage />);
    expect(screen.getByText("System Ready")).toBeInTheDocument();
    expect(screen.getByText(/is active and default/i)).toBeInTheDocument();
    expect(screen.queryByText(/retailer visit creation is currently blocked/i)).not.toBeInTheDocument();
  });

  it("shows Setup Incomplete and lists exactly which blocking checks are failing, with a Configure link", () => {
    readinessMock.mockReturnValue({
      isLoading: false,
      overallReady: false,
      blockingIssues: [item("visit_template", "Default Visit Template", "missing", "No active default Visit Template exists", true)],
      warningCount: 1,
      items: [
        item("visit_template", "Default Visit Template", "missing", "No active default Visit Template exists", true),
        item("beats", "Beats", "warning", "No Beats configured"),
      ],
    });

    renderWithClient(<SystemReadinessPage />);
    expect(screen.getByText("Setup Incomplete")).toBeInTheDocument();
    expect(screen.getByText(/retailer visit creation is currently blocked/i)).toBeInTheDocument();
    expect(screen.getByText("Configure Default Visit Template")).toBeInTheDocument();
  });
});
