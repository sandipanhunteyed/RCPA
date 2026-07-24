import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DoctorReferenceSection } from "@/components/retailer-visits/sections/DoctorReferenceSection";
import { makeSection, makeVisit } from "@/test/fixtures";
import { renderWithClient } from "@/test/testUtils";

const createMock = vi.fn().mockResolvedValue({});

vi.mock("@/lib/retailerVisitApi", () => ({
  doctorReferenceRowApi: { create: (...args: unknown[]) => createMock(...args), update: vi.fn().mockResolvedValue({}), remove: vi.fn().mockResolvedValue({ ok: true }) },
}));

const locationsByDoctor: Record<string, { id: string; clinic_name: string; location_type: string }[]> = {
  "doctor-1": [{ id: "loc-1", clinic_name: "City Clinic", location_type: "clinic" }],
  "doctor-2": [{ id: "loc-2", clinic_name: "Metro Hospital", location_type: "hospital" }],
};

vi.mock("@/lib/visitMasterOptions", () => ({
  useDoctors: () => ({
    data: [
      { id: "doctor-1", name: "Dr. Asha Rao" },
      { id: "doctor-2", name: "Dr. Vikram Shah" },
    ],
  }),
  useDoctorPracticeLocations: (doctorId?: string) => ({ data: doctorId ? locationsByDoctor[doctorId] ?? [] : [], isLoading: false }),
  useTerritories: () => ({ data: [] }),
  useHospitals: () => ({ data: [] }),
}));

vi.mock("@/lib/masterRequestsApi", () => ({
  listMyMasterRequests: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 20 }),
  createMasterRequest: vi.fn(),
  duplicateCheckMasterRequest: vi.fn(),
  submitMasterRequest: vi.fn(),
}));

describe("DoctorReferenceSection", () => {
  it("only shows practice locations belonging to the selected doctor", async () => {
    const visit = makeVisit({ doctor_references: [] });
    const section = makeSection({ section_key: "doctor_references", fields: [] });
    renderWithClient(<DoctorReferenceSection visit={visit} section={section} readOnly={false} />);

    await userEvent.selectOptions(screen.getByLabelText("Doctor"), "doctor-1");
    await waitFor(() => expect(screen.getByRole("option", { name: "City Clinic" })).toBeInTheDocument());
    expect(screen.queryByRole("option", { name: "Metro Hospital" })).not.toBeInTheDocument();
  });

  it("resets the selected practice location when the doctor changes", async () => {
    const visit = makeVisit({ doctor_references: [] });
    const section = makeSection({ section_key: "doctor_references", fields: [] });
    renderWithClient(<DoctorReferenceSection visit={visit} section={section} readOnly={false} />);

    const doctorSelect = screen.getByLabelText("Doctor") as HTMLSelectElement;
    const locationSelect = screen.getByLabelText(/practice location/i) as HTMLSelectElement;

    await userEvent.selectOptions(doctorSelect, "doctor-1");
    await waitFor(() => expect(screen.getByRole("option", { name: "City Clinic" })).toBeInTheDocument());
    await userEvent.selectOptions(locationSelect, "loc-1");
    expect(locationSelect.value).toBe("loc-1");

    await userEvent.selectOptions(doctorSelect, "doctor-2");
    await waitFor(() => expect(locationSelect.value).toBe(""));
  });

  it("submits the reference with only the doctor selected when no location exists", async () => {
    const visit = makeVisit({ doctor_references: [] });
    const section = makeSection({ section_key: "doctor_references", fields: [] });
    renderWithClient(<DoctorReferenceSection visit={visit} section={section} readOnly={false} />);

    await userEvent.selectOptions(screen.getByLabelText("Doctor"), "doctor-1");
    await userEvent.click(screen.getByRole("button", { name: /add doctor reference/i }));
    expect(createMock).toHaveBeenCalledWith("visit-1", expect.objectContaining({ doctor_id: "doctor-1" }));
  });
});
