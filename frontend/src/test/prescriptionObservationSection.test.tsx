import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PrescriptionObservationSection } from "@/components/retailer-visits/sections/PrescriptionObservationSection";
import { makeSection, makeVisit } from "@/test/fixtures";
import { renderWithClient } from "@/test/testUtils";

const createMock = vi.fn().mockResolvedValue({});

vi.mock("@/lib/retailerVisitApi", () => ({
  prescriptionRowApi: { create: (...args: unknown[]) => createMock(...args), update: vi.fn().mockResolvedValue({}), remove: vi.fn().mockResolvedValue({ ok: true }) },
}));

vi.mock("@/lib/visitMasterOptions", () => ({
  useDoctors: () => ({ data: [{ id: "doctor-1", name: "Dr. Asha Rao" }] }),
  useProducts: () => ({ data: [{ id: "prod-1", name: "Absovit LC" }] }),
  useCompetitors: () => ({ data: [{ id: "comp-1", name: "Rival Brand" }] }),
  useDoctorPracticeLocations: () => ({ data: [], isLoading: false }),
  useTerritories: () => ({ data: [] }),
  useHospitals: () => ({ data: [] }),
}));

vi.mock("@/lib/masterRequestsApi", () => ({
  listMyMasterRequests: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 20 }),
  createMasterRequest: vi.fn(),
  duplicateCheckMasterRequest: vi.fn(),
  submitMasterRequest: vi.fn(),
}));

async function fillCommonFields() {
  await userEvent.selectOptions(screen.getByLabelText("Doctor"), "doctor-1");
  await userEvent.type(screen.getByLabelText(/estimated prescription count/i), "5");
}

describe("PrescriptionObservationSection", () => {
  it("keeps Add disabled when neither a company nor a competitor product is selected", async () => {
    const visit = makeVisit({ prescriptions: [] });
    const section = makeSection({ section_key: "prescription_observation", fields: [] });
    renderWithClient(<PrescriptionObservationSection visit={visit} section={section} readOnly={false} />);

    await fillCommonFields();
    expect(screen.getByRole("button", { name: /add prescription/i })).toBeDisabled();

    await userEvent.selectOptions(screen.getByLabelText(/company product/i), "prod-1");
    expect(screen.getByRole("button", { name: /add prescription/i })).toBeEnabled();
  });

  it("submits with period_type and confidence_level from the controlled vocabulary", async () => {
    const visit = makeVisit({ prescriptions: [] });
    const section = makeSection({ section_key: "prescription_observation", fields: [] });
    renderWithClient(<PrescriptionObservationSection visit={visit} section={section} readOnly={false} />);

    await fillCommonFields();
    await userEvent.selectOptions(screen.getByLabelText(/competitor product/i), "comp-1");
    await userEvent.selectOptions(screen.getByLabelText(/^period$/i), "monthly");
    await userEvent.selectOptions(screen.getByLabelText(/confidence level/i), "high");
    await userEvent.click(screen.getByRole("button", { name: /add prescription/i }));

    expect(createMock).toHaveBeenCalledWith(
      "visit-1",
      expect.objectContaining({ doctor_id: "doctor-1", competitor_product_id: "comp-1", estimated_prescription_count: 5, period_type: "monthly", confidence_level: "high" })
    );
  });

  it("rejects a negative prescription count on the client before calling the API", async () => {
    const visit = makeVisit({ prescriptions: [] });
    const section = makeSection({ section_key: "prescription_observation", fields: [] });
    renderWithClient(<PrescriptionObservationSection visit={visit} section={section} readOnly={false} />);

    await userEvent.selectOptions(screen.getByLabelText("Doctor"), "doctor-1");
    await userEvent.selectOptions(screen.getByLabelText(/company product/i), "prod-1");
    await userEvent.type(screen.getByLabelText(/estimated prescription count/i), "-1");

    expect(screen.getByText(/must be zero or greater/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add prescription/i })).toBeDisabled();
  });
});
