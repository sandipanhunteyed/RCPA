import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CompanyPage from "@/app/admin/company/page";
import { renderWithClient } from "@/test/testUtils";

const apiMock = vi.fn();

vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
  pageUrl: (path: string, params: Record<string, unknown> = {}) => `${path}?${new URLSearchParams(params as Record<string, string>).toString()}`,
}));

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

describe("CompanyPage", () => {
  it("loads and displays the current company's name and code", async () => {
    apiMock.mockImplementation((path: string) => {
      if (path === "/auth/me") return Promise.resolve({ id: "user-1", company_id: "co-1", name: "Admin", email: "admin@rcpa.local", role: "admin", permissions: [] });
      if (path === "/companies/co-1") return Promise.resolve({ id: "co-1", name: "RCPA Pharma", code: "RCPA", is_active: true });
      return Promise.resolve({});
    });

    renderWithClient(<CompanyPage />);

    expect(await screen.findByDisplayValue("RCPA Pharma")).toBeInTheDocument();
    expect(screen.getByDisplayValue("RCPA")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
  });

  it("enables Save Changes once edited and PATCHes the company", async () => {
    apiMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path === "/auth/me") return Promise.resolve({ id: "user-1", company_id: "co-1", name: "Admin", email: "admin@rcpa.local", role: "admin", permissions: [] });
      if (path === "/companies/co-1" && !init) return Promise.resolve({ id: "co-1", name: "RCPA Pharma", code: "RCPA", is_active: true });
      if (path === "/companies/co-1" && init?.method === "PATCH") return Promise.resolve({ id: "co-1", name: "RCPA Pharma Ltd", code: "RCPA", is_active: true });
      return Promise.resolve({});
    });

    renderWithClient(<CompanyPage />);
    await screen.findByDisplayValue("RCPA Pharma");

    const nameInput = screen.getByLabelText("Company Name");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "RCPA Pharma Ltd");

    const saveButton = screen.getByRole("button", { name: /save changes/i });
    expect(saveButton).toBeEnabled();
    await userEvent.click(saveButton);

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith("/companies/co-1", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ name: "RCPA Pharma Ltd", code: "RCPA" }) })),
    );
  });
});
