import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import NotificationsPage from "@/app/notifications/page";
import { renderWithClient } from "@/test/testUtils";

const apiMock = vi.fn();

vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
  pageUrl: (path: string, params: Record<string, unknown> = {}) => `${path}?${new URLSearchParams(params as Record<string, string>).toString()}`,
}));

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

describe("NotificationsPage", () => {
  it("shows an honest error state instead of a false empty state when the list fails to load", async () => {
    apiMock.mockImplementation((path: string) => {
      if (path.startsWith("/notifications?")) return Promise.reject(new Error("network error"));
      if (path === "/notification-preferences") return Promise.resolve({ id: "p1", company_id: "co-1", user_id: "u1", in_app_enabled: true, email_enabled: false, push_enabled: false, survey_submitted: true, survey_approved: true, survey_rejected: true, user_security: true, imports: true, created_at: "", updated_at: "" });
      return Promise.resolve({});
    });

    renderWithClient(<NotificationsPage />);

    expect(await screen.findByText(/could not load notifications right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/no notifications found for this filter/i)).not.toBeInTheDocument();
  });

  it("renders notifications and preferences from real data", async () => {
    apiMock.mockImplementation((path: string) => {
      if (path.startsWith("/notifications?")) {
        return Promise.resolve({ items: [{ id: "n1", company_id: "co-1", recipient_user_id: "u1", type: "survey_submitted", title: "Survey submitted", message: "A survey was submitted", severity: "info", is_read: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }], total: 1, page: 1, size: 12 });
      }
      if (path === "/notification-preferences") return Promise.resolve({ id: "p1", company_id: "co-1", user_id: "u1", in_app_enabled: true, email_enabled: false, push_enabled: false, survey_submitted: true, survey_approved: true, survey_rejected: true, user_security: true, imports: true, created_at: "", updated_at: "" });
      return Promise.resolve({});
    });

    renderWithClient(<NotificationsPage />);

    expect(await screen.findByText("Survey submitted")).toBeInTheDocument();
    expect(screen.getByText("In-app notifications")).toBeInTheDocument();
  });
});
