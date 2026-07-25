import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DoctorPicker } from "@/components/retailer-visits/DoctorPicker";
import { renderWithClient } from "@/test/testUtils";

const useDoctorsMock = vi.fn(() => ({ data: [{ id: "doctor-1", name: "Dr. Asha Rao" }], isLoading: false }));

vi.mock("@/lib/visitMasterOptions", () => ({
  useDoctors: () => useDoctorsMock(),
  useTerritories: () => ({ data: [] }),
  useHospitals: () => ({ data: [] }),
}));

const listMock = vi.fn().mockResolvedValue({
  items: [{ id: "req-1", requested_name: "Dr New Guy", master_type: "doctor", status: "approved", created_master_id: "doctor-99" }],
  total: 1,
  page: 1,
  size: 20,
});

vi.mock("@/lib/masterRequestsApi", () => ({
  listMyMasterRequests: (...args: unknown[]) => listMock(...args),
  createMasterRequest: vi.fn(),
  duplicateCheckMasterRequest: vi.fn(),
  submitMasterRequest: vi.fn(),
}));

describe("DoctorPicker", () => {
  it("shows the requester's own pending/approved doctor requests distinctly from the official Doctor dropdown", async () => {
    renderWithClient(<DoctorPicker id="doctor-select" value="" onChange={vi.fn()} />);
    expect(screen.getByRole("option", { name: "Dr. Asha Rao" })).toBeInTheDocument();
    expect(await screen.findByText("Dr New Guy")).toBeInTheDocument();
    expect(screen.getByText("approved")).toBeInTheDocument();
  });

  it("selecting an approved request's official master calls onChange with the created doctor id", async () => {
    const onChange = vi.fn();
    renderWithClient(<DoctorPicker id="doctor-select" value="" onChange={onChange} />);

    await userEvent.click(await screen.findByRole("button", { name: /use this/i }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("doctor-99"));
  });

  it("hides the Request New button when the picker is disabled (read-only visit)", () => {
    renderWithClient(<DoctorPicker id="doctor-select" value="" onChange={vi.fn()} disabled />);
    expect(screen.queryByRole("button", { name: /request new/i })).not.toBeInTheDocument();
  });

  it("shows a clear message instead of hiding the section when no official doctors exist", () => {
    useDoctorsMock.mockReturnValueOnce({ data: [], isLoading: false });
    renderWithClient(<DoctorPicker id="doctor-select" value="" onChange={vi.fn()} />);
    expect(screen.getByText(/no official doctors are available\. use request new doctor/i)).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /request new/i })).toBeInTheDocument();
  });
});
