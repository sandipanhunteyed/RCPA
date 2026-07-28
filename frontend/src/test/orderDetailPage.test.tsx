import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import OrderDetailPage from "@/app/orders/[orderId]/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ orderId: "o1" }),
  useRouter: () => ({ push: vi.fn() }),
}));

const fetchOrderMock = vi.fn();
const updateOrderStatusMock = vi.fn();
vi.mock("@/lib/orderApi", () => ({
  fetchOrder: (...args: unknown[]) => fetchOrderMock(...args),
  updateOrderStatus: (...args: unknown[]) => updateOrderStatusMock(...args),
}));

vi.mock("@/lib/visitMasterOptions", () => ({
  useRetailer: () => ({ data: { id: "ret-1", name: "City Pharmacy" } }),
  useTerritory: () => ({ data: { id: "terr-1", name: "North Zone" } }),
  useUserById: () => ({ data: { id: "u1", name: "Asha Rao" } }),
  useProducts: () => ({ data: [{ id: "p1", name: "Absoliv" }] }),
}));

const authStoreState: { user: { role: string; permissions: string[] } | null } = { user: { role: "admin", permissions: ["orders.manage"] } };
vi.mock("@/stores/authStore", () => ({
  useAuthStore: (selector: (state: typeof authStoreState) => unknown) => selector(authStoreState),
}));

function orderDetail(overrides: Partial<Record<string, unknown>> = {}) {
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
    remarks: null,
    confirmed_at: null,
    dispatched_at: null,
    delivered_at: null,
    cancelled_at: null,
    items: [{ id: "i1", product_id: "p1", quantity: "10", unit_price: "25", line_amount: "250" }],
    created_at: "2026-07-28T04:00:00Z",
    updated_at: "2026-07-28T04:00:00Z",
    ...overrides,
  };
}

describe("OrderDetailPage", () => {
  it("shows line items and only the valid next-status actions for a pending order", async () => {
    fetchOrderMock.mockResolvedValue(orderDetail());
    renderWithClient(<OrderDetailPage />);

    expect(await screen.findByText("ORD-202607-00001")).toBeInTheDocument();
    expect(screen.getByText("Absoliv")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /confirm order/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /cancel order/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /mark dispatched/i })).not.toBeInTheDocument();
  });

  it("confirms an order and reflects the updated status", async () => {
    fetchOrderMock.mockResolvedValue(orderDetail());
    updateOrderStatusMock.mockResolvedValue(orderDetail({ status: "confirmed", confirmed_at: "2026-07-28T05:00:00Z" }));
    renderWithClient(<OrderDetailPage />);

    await userEvent.click(await screen.findByRole("button", { name: /confirm order/i }));

    await waitFor(() => expect(updateOrderStatusMock).toHaveBeenCalledWith("o1", "confirmed"));
  });

  it("hides status action buttons for a user without orders.manage", async () => {
    authStoreState.user = { role: "manager", permissions: ["orders.view"] };
    fetchOrderMock.mockResolvedValue(orderDetail());
    renderWithClient(<OrderDetailPage />);

    await screen.findByText("ORD-202607-00001");
    expect(screen.queryByRole("button", { name: /confirm order/i })).not.toBeInTheDocument();
    expect(screen.getByText(/view-only access/i)).toBeInTheDocument();
    authStoreState.user = { role: "admin", permissions: ["orders.manage"] };
  });
});
