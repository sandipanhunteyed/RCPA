import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitForElementToBeRemoved } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CommandPalette } from "@/components/shared/CommandPalette";
import type { UserMe } from "@/types/auth";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock }) }));

const apiMock = vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 5 });
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: (...args: unknown[]) => apiMock(...args) };
});

function renderPalette(user?: UserMe) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CommandPalette user={user} />
    </QueryClientProvider>,
  );
}

const admin: UserMe = { id: "u1", company_id: "c1", name: "Admin", email: "a@x.com", role: "super_admin", permissions: [] };

beforeEach(() => {
  pushMock.mockClear();
  apiMock.mockClear();
});

describe("CommandPalette", () => {
  it("is closed by default and shows a search trigger", () => {
    renderPalette(admin);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Search...")).toBeInTheDocument();
  });

  it("opens on Ctrl+K and closes on Escape", async () => {
    const user = userEvent.setup();
    renderPalette(admin);
    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitForElementToBeRemoved(() => screen.queryByRole("dialog"));
  });

  it("filters static nav pages by typed query", async () => {
    const user = userEvent.setup();
    renderPalette(admin);
    await user.click(screen.getByText("Search..."));
    const input = await screen.findByPlaceholderText(/Search pages/);
    await user.type(input, "Reports Centre");
    expect(await screen.findByText("Reports Centre")).toBeInTheDocument();
  });

  it("navigates to the highlighted result on Enter", async () => {
    const user = userEvent.setup();
    renderPalette(admin);
    await user.click(screen.getByText("Search..."));
    const input = await screen.findByPlaceholderText(/Search pages/);
    await user.type(input, "Reports Centre");
    await screen.findByText("Reports Centre");
    await user.keyboard("{Enter}");
    expect(pushMock).toHaveBeenCalledWith("/reports");
  });

  it("does not query live entity search endpoints for a short query", async () => {
    const user = userEvent.setup();
    renderPalette(admin);
    await user.click(screen.getByText("Search..."));
    const input = await screen.findByPlaceholderText(/Search pages/);
    await user.type(input, "a");
    expect(apiMock).not.toHaveBeenCalled();
  });
});
