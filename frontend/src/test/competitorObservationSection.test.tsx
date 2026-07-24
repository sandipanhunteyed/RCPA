import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CompetitorObservationSection } from "@/components/retailer-visits/sections/CompetitorObservationSection";
import { makeSection, makeVisit } from "@/test/fixtures";
import { renderWithClient } from "@/test/testUtils";

const createMock = vi.fn().mockResolvedValue({});

vi.mock("@/lib/retailerVisitApi", () => ({
  competitorRowApi: { create: (...args: unknown[]) => createMock(...args), update: vi.fn().mockResolvedValue({}), remove: vi.fn().mockResolvedValue({ ok: true }) },
}));

vi.mock("@/lib/visitMasterOptions", () => ({
  useCompetitors: () => ({ data: [{ id: "comp-1", name: "Rival Brand X" }] }),
  useProducts: () => ({ data: [{ id: "prod-1", name: "Our Product" }] }),
  useCompanies: () => ({ data: [{ id: "company-2", name: "Rival Pharma Co" }] }),
  useTerritories: () => ({ data: [] }),
  useHospitals: () => ({ data: [] }),
}));

const duplicateCheckMock = vi.fn().mockResolvedValue({ matches: [] });
const createRequestMock = vi.fn().mockResolvedValue({ id: "req-1", requested_name: "New Rival" });
const submitRequestMock = vi.fn().mockResolvedValue({
  message: "Master request submitted",
  request: { id: "req-1", requested_name: "New Rival", master_type: "competitor", status: "submitted", created_master_id: null },
});

vi.mock("@/lib/masterRequestsApi", () => ({
  listMyMasterRequests: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 20 }),
  createMasterRequest: (...args: unknown[]) => createRequestMock(...args),
  duplicateCheckMasterRequest: (...args: unknown[]) => duplicateCheckMock(...args),
  submitMasterRequest: (...args: unknown[]) => submitRequestMock(...args),
}));

describe("CompetitorObservationSection", () => {
  it("keeps Add disabled until a competitor product or a brand name is provided", async () => {
    const visit = makeVisit({ competitors: [] });
    const section = makeSection({ section_key: "competitor_observation", fields: [] });
    renderWithClient(<CompetitorObservationSection visit={visit} section={section} readOnly={false} />);

    expect(screen.getByRole("button", { name: /add competitor/i })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/manual brand name/i), "Local Rival");
    expect(screen.getByRole("button", { name: /add competitor/i })).toBeEnabled();
  });

  it("allows adding by selecting an official competitor product without a brand name", async () => {
    const visit = makeVisit({ competitors: [] });
    const section = makeSection({ section_key: "competitor_observation", fields: [] });
    renderWithClient(<CompetitorObservationSection visit={visit} section={section} readOnly={false} />);

    await userEvent.selectOptions(screen.getByLabelText(/competitor product/i), "comp-1");
    await userEvent.click(screen.getByRole("button", { name: /add competitor/i }));
    expect(createMock).toHaveBeenCalledWith("visit-1", expect.objectContaining({ competitor_product_id: "comp-1" }));
  });

  it("requesting a new competitor submits the master request and adds a pending row using the requested name as brand_name", async () => {
    const visit = makeVisit({ competitors: [] });
    const section = makeSection({ section_key: "competitor_observation", fields: [] });
    renderWithClient(<CompetitorObservationSection visit={visit} section={section} readOnly={false} />);

    await userEvent.type(screen.getByLabelText(/manual brand name/i), "New Rival");
    await userEvent.click(screen.getByRole("button", { name: /request new/i }));

    const dialogNameInput = await screen.findByPlaceholderText("Competitor Name");
    expect(dialogNameInput).toHaveValue("New Rival");
    await userEvent.click(screen.getByRole("button", { name: /submit request/i }));

    await waitFor(() => expect(screen.queryByPlaceholderText("Competitor Name")).not.toBeInTheDocument());
    expect(duplicateCheckMock).toHaveBeenCalled();
    expect(createRequestMock).toHaveBeenCalled();
    expect(submitRequestMock).toHaveBeenCalledWith("req-1");
    expect(createMock).toHaveBeenCalledWith(
      "visit-1",
      expect.objectContaining({ brand_name: "New Rival", custom_values: { pending_competitor_request_id: "req-1" } })
    );
  });
});
