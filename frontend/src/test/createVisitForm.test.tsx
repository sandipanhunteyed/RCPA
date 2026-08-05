import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CreateVisitForm } from "@/components/retailer-visits/CreateVisitForm";
import { renderWithClient } from "@/test/testUtils";

const pushMock = vi.fn();
const createMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("@/lib/retailerVisitApi", () => ({
  createRetailerVisit: (...args: unknown[]) => createMock(...args),
}));

vi.mock("@/stores/authStore", () => ({
  useAuthStore: (selector: (state: { user: { id: string; name: string; role: string } }) => unknown) => selector({ user: { id: "user-1", name: "Field Rep", role: "field_staff" } }),
}));

vi.mock("@/lib/visitMasterOptions", () => ({
  useTerritories: () => ({ data: [{ id: "territory-1", name: "North Zone" }, { id: "territory-2", name: "South Zone" }] }),
  useBeats: () => ({
    data: [
      { id: "beat-1", name: "Beat A", territory_id: "territory-1" },
      { id: "beat-2", name: "Beat B", territory_id: "territory-2" },
    ],
  }),
  useRetailers: () => ({
    data: [
      { id: "retailer-1", name: "North Pharmacy", territory_id: "territory-1", beat_id: "beat-1" },
      { id: "retailer-2", name: "South Pharmacy", territory_id: "territory-2", beat_id: "beat-2" },
      { id: "retailer-3", name: "Unassigned Pharmacy", territory_id: null, beat_id: null },
    ],
  }),
  useEmployees: () => ({ data: [] }),
}));

describe("CreateVisitForm", () => {
  beforeEach(() => {
    pushMock.mockReset();
    createMock.mockReset();
  });

  it("auto-fills territory and beat from the selected retailer's own master data", async () => {
    renderWithClient(<CreateVisitForm />);

    await userEvent.selectOptions(screen.getByLabelText(/retailer/i), "retailer-1");

    expect(await screen.findByText("North Zone")).toBeInTheDocument();
    expect(screen.getByText("Beat A")).toBeInTheDocument();
  });

  it("blocks visit creation and warns when the selected retailer has no territory assigned", async () => {
    renderWithClient(<CreateVisitForm />);

    await userEvent.selectOptions(screen.getByLabelText(/retailer/i), "retailer-3");

    expect(await screen.findByText(/no territory assigned/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create visit & continue/i })).toBeDisabled();
  });

  it("does not expose an MR selector to field staff", () => {
    renderWithClient(<CreateVisitForm />);
    expect(screen.queryByLabelText(/mr user/i)).not.toBeInTheDocument();
  });

  it("creates a draft visit and redirects to the workspace using the server-issued reference", async () => {
    createMock.mockResolvedValueOnce({ id: "visit-9", visit_reference: "RV-202607-00009" });
    renderWithClient(<CreateVisitForm />);

    await userEvent.selectOptions(screen.getByLabelText(/retailer/i), "retailer-1");
    await userEvent.click(screen.getByRole("button", { name: /create visit & continue/i }));

    await waitFor(() => expect(createMock).toHaveBeenCalled());
    expect(createMock.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ territory_id: "territory-1", retailer_id: "retailer-1" }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/retailer-visits/visit-9"));
  });

  it("shows the precise backend validation message when creation fails, and does not redirect", async () => {
    createMock.mockRejectedValueOnce(new Error("Visit territory does not match the retailer's assigned territory"));
    const toastEvents: string[] = [];
    const listener = (event: Event) => toastEvents.push((event as CustomEvent).detail.description);
    window.addEventListener("rcpa-toast", listener);

    renderWithClient(<CreateVisitForm />);
    await userEvent.selectOptions(screen.getByLabelText(/retailer/i), "retailer-1");
    await userEvent.click(screen.getByRole("button", { name: /create visit & continue/i }));

    await waitFor(() => expect(toastEvents).toContain("Visit territory does not match the retailer's assigned territory"));
    expect(pushMock).not.toHaveBeenCalled();
    window.removeEventListener("rcpa-toast", listener);
  });

  it("preselects the retailer and auto-resolves territory/beat when deep-linked with defaultRetailerId, without auto-creating a visit", async () => {
    renderWithClient(<CreateVisitForm defaultRetailerId="retailer-2" />);

    expect(await screen.findByText("South Zone")).toBeInTheDocument();
    expect(screen.getByText("Beat B")).toBeInTheDocument();
    expect(screen.getByLabelText(/retailer/i)).toHaveValue("retailer-2");
    // Opening the deep link alone must never create a draft -- only submitting does.
    expect(createMock).not.toHaveBeenCalled();
  });

  it("explains that this is the first of two steps and previews the rest of the workflow", () => {
    renderWithClient(<CreateVisitForm />);
    expect(screen.getByText(/what happens next/i)).toBeInTheDocument();
    ["Visit Context", "GPS Check-In", "Products", "Competitors", "Doctors", "Prescriptions", "Outcome", "Check-Out and Submit"].forEach((step) => {
      expect(screen.getByText(step)).toBeInTheDocument();
    });
  });
});
