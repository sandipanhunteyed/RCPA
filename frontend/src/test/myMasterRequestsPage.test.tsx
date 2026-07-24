import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MyMasterRequestsPage from "@/app/master-requests/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

vi.mock("@/lib/visitMasterOptions", () => ({
  useTerritories: () => ({ data: [{ id: "terr-1", name: "North Zone" }] }),
  useHospitals: () => ({ data: [] }),
}));

const listMock = vi.fn().mockResolvedValue({
  items: [
    { id: "req-1", requested_name: "Dr Pending", master_type: "doctor", status: "submitted", duplicate_snapshot: {}, created_at: "2026-01-01T00:00:00Z" },
    { id: "req-2", requested_name: "North Loop", master_type: "beat", status: "approved", created_master_id: "beat-9", duplicate_snapshot: {}, created_at: "2026-01-02T00:00:00Z" },
  ],
  total: 2,
  page: 1,
  size: 20,
});
const getDetailMock = vi.fn().mockResolvedValue({
  id: "req-1",
  requested_name: "Dr Pending",
  master_type: "doctor",
  status: "submitted",
  values: [],
  comments: [],
  links: [],
  duplicate_matches: [],
  created_at: "2026-01-01T00:00:00Z",
});
const createRequestMock = vi.fn().mockResolvedValue({ id: "req-3", requested_name: "New Retailer" });
const submitRequestMock = vi.fn().mockResolvedValue({ message: "ok", request: { id: "req-3", requested_name: "New Retailer", master_type: "retailer", status: "submitted" } });

vi.mock("@/lib/masterRequestsApi", () => ({
  listMyMasterRequests: (...args: unknown[]) => listMock(...args),
  getMyMasterRequest: (...args: unknown[]) => getDetailMock(...args),
  createMasterRequest: (...args: unknown[]) => createRequestMock(...args),
  duplicateCheckMasterRequest: vi.fn().mockResolvedValue({ matches: [] }),
  submitMasterRequest: (...args: unknown[]) => submitRequestMock(...args),
}));

describe("MyMasterRequestsPage", () => {
  it("lists the requester's own requests with type and status", async () => {
    renderWithClient(<MyMasterRequestsPage />);
    expect(await screen.findByText("Dr Pending")).toBeInTheDocument();
    expect(screen.getByText("North Loop")).toBeInTheDocument();
    expect(screen.getByText("approved")).toBeInTheDocument();
    expect(screen.getByText("submitted")).toBeInTheDocument();
  });

  it("expands a row to fetch and show its full detail", async () => {
    renderWithClient(<MyMasterRequestsPage />);
    await userEvent.click(await screen.findByText("Dr Pending"));
    await waitFor(() => expect(getDetailMock).toHaveBeenCalledWith("req-1"));
  });

  it("opens the type picker then the create dialog for a standalone Retailer request", async () => {
    renderWithClient(<MyMasterRequestsPage />);
    await userEvent.click(await screen.findByRole("button", { name: /new request/i }));
    await userEvent.click(screen.getByRole("button", { name: "Retailer" }));

    expect(await screen.findByText("Request New Retailer")).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText("Retailer Name"), "New Retailer");
    await userEvent.click(screen.getByRole("button", { name: /submit request/i }));

    await waitFor(() => expect(submitRequestMock).toHaveBeenCalledWith("req-3"));
  });
});
