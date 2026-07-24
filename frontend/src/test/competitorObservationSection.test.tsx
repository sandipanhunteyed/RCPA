import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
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

  it("shows the Phase 6 messaging instead of a live master-request button", () => {
    const visit = makeVisit({ competitors: [] });
    const section = makeSection({ section_key: "competitor_observation", fields: [] });
    renderWithClient(<CompetitorObservationSection visit={visit} section={section} readOnly={false} />);
    expect(screen.getByText(/phase 6/i)).toBeInTheDocument();
  });
});
