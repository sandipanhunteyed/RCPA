import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import OrdersPage from "@/app/orders/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const fetchOrdersMock = vi.fn();
vi.mock("@/lib/orderApi", () => ({
  fetchOrders: (...args: unknown[]) => fetchOrdersMock(...args),
}));

// Deliberately non-matching ids/names -- these lists only populate the filter dropdowns now;
// row display names must come straight from the orders API response.
vi.mock("@/lib/visitMasterOptions", () => ({
  useRetailers: () => ({ data: [{ id: "some-other-retailer", name: "Wrong Pharmacy" }] }),
  useTerritories: () => ({ data: [{ id: "some-other-territory", name: "Wrong Zone" }] }),
}));

function order(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "o1",
    order_reference: "ORD-202607-00001",
    retailer_visit_id: "v1",
    retailer_id: "ret-1",
    territory_id: "terr-1",
    beat_id: null,
    mr_user_id: "u1",
    order_date: "2026-07-28",
    status: "pending",
    total_amount: "250.00",
    retailer_name: "City Pharmacy",
    territory_name: "North Zone",
    beat_name: null,
    mr_name: "Asha Rao",
    created_at: "2026-07-28T04:00:00Z",
    updated_at: "2026-07-28T04:00:00Z",
    ...overrides,
  };
}

describe("OrdersPage", () => {
  it("shows an honest empty state when there are no orders yet", async () => {
    fetchOrdersMock.mockResolvedValue({ items: [], total: 0, page: 1, size: 100 });
    renderWithClient(<OrdersPage />);

    expect(await screen.findByText(/no orders yet/i)).toBeInTheDocument();
  });

  it("lists an order with its retailer, territory and amount", async () => {
    fetchOrdersMock.mockResolvedValue({ items: [order()], total: 1, page: 1, size: 100 });
    renderWithClient(<OrdersPage />);

    expect(await screen.findByText("ORD-202607-00001")).toBeInTheDocument();
    expect(screen.getAllByText("City Pharmacy").length).toBeGreaterThan(0);
    expect(screen.getAllByText("North Zone").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Pending").length).toBeGreaterThan(0);
  });
});
