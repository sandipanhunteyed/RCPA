import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CreateUserWizard } from "@/components/users/CreateUserWizard";
import { renderWithClient } from "@/test/testUtils";

const apiMock = vi.fn();

vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
  pageUrl: (path: string, params: Record<string, unknown> = {}) => `${path}?${new URLSearchParams(params as Record<string, string>).toString()}`,
}));

vi.mock("@/lib/visitMasterOptions", () => ({
  useTerritories: () => ({ data: [{ id: "terr-1", name: "North Zone" }], isLoading: false, isError: false }),
  useBeats: () => ({ data: [{ id: "beat-1", name: "Beat A" }], isLoading: false, isError: false }),
}));

function mockRoutes() {
  apiMock.mockImplementation((path: string) => {
    if (path.startsWith("/roles?")) return Promise.resolve({ items: [{ id: "role-1", name: "Medical Representative", code: "mr", description: "Field role", is_active: true }], total: 1 });
    if (path.startsWith("/users?")) return Promise.resolve({ items: [{ id: "mgr-1", name: "Manager One", email: "mgr@example.com", role_id: "role-mgr", is_active: true }], total: 1 });
    if (path.startsWith("/roles/role-1/permissions")) return Promise.resolve([{ id: "perm-1", code: "retailers.view", description: "" }]);
    if (path === "/users") return Promise.resolve({ id: "new-user" });
    return Promise.resolve({});
  });
}

describe("CreateUserWizard", () => {
  it("blocks Next on the General step until name, email and an 8+ character password are filled in", async () => {
    mockRoutes();
    renderWithClient(<CreateUserWizard open onClose={() => {}} />);

    const nextButton = screen.getByRole("button", { name: /next/i });
    expect(nextButton).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Full Name"), "Asha Rao");
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(screen.getByLabelText(/temporary password/i), "supersecret");

    expect(nextButton).toBeEnabled();
  });

  it("requires a role to be picked before moving past the Role step", async () => {
    mockRoutes();
    renderWithClient(<CreateUserWizard open onClose={() => {}} />);

    await userEvent.type(screen.getByLabelText("Full Name"), "Asha Rao");
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(screen.getByLabelText(/temporary password/i), "supersecret");
    await userEvent.click(screen.getByRole("button", { name: /next/i }));

    await screen.findByText(/the role determines what this user can see/i);
    expect(screen.getByRole("button", { name: /next/i })).toBeDisabled();

    await userEvent.selectOptions(await screen.findByLabelText("Role"), "role-1");
    expect(screen.getByRole("button", { name: /next/i })).toBeEnabled();
  });

  it("creates the user on Review without sending a beat_id (no backend field exists for it)", async () => {
    mockRoutes();
    const onClose = vi.fn();
    renderWithClient(<CreateUserWizard open onClose={onClose} />);

    await userEvent.type(screen.getByLabelText("Full Name"), "Asha Rao");
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(screen.getByLabelText(/temporary password/i), "supersecret");
    await userEvent.click(screen.getByRole("button", { name: /next/i }));

    await userEvent.selectOptions(await screen.findByLabelText("Role"), "role-1");
    await userEvent.click(screen.getByRole("button", { name: /next/i })); // -> manager
    await userEvent.click(screen.getByRole("button", { name: /next/i })); // -> territory
    await userEvent.click(screen.getByRole("button", { name: /next/i })); // -> beat
    await userEvent.click(screen.getByRole("button", { name: /next/i })); // -> permissions
    await userEvent.click(screen.getByRole("button", { name: /next/i })); // -> review

    await userEvent.click(screen.getByRole("button", { name: /create user/i }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith(
        "/users",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ name: "Asha Rao", email: "asha@example.com", role_id: "role-1", password: "supersecret", is_active: true }),
        }),
      ),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
