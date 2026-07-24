import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MasterRequestCreateDialog } from "@/components/master-requests/MasterRequestCreateDialog";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/lib/visitMasterOptions", () => ({
  useTerritories: () => ({ data: [{ id: "terr-1", name: "North Zone" }] }),
  useHospitals: () => ({ data: [{ id: "hosp-1", name: "City Hospital" }] }),
}));

const duplicateCheckMock = vi.fn().mockResolvedValue({ matches: [] });
const createRequestMock = vi.fn().mockResolvedValue({ id: "req-1", requested_name: "North Loop" });
const submitRequestMock = vi.fn().mockResolvedValue({
  message: "Master request submitted",
  request: { id: "req-1", requested_name: "North Loop", master_type: "beat", status: "submitted", created_master_id: null },
});

vi.mock("@/lib/masterRequestsApi", () => ({
  createMasterRequest: (...args: unknown[]) => createRequestMock(...args),
  duplicateCheckMasterRequest: (...args: unknown[]) => duplicateCheckMock(...args),
  submitMasterRequest: (...args: unknown[]) => submitRequestMock(...args),
}));

describe("MasterRequestCreateDialog", () => {
  it("renders nothing when config is null", () => {
    const { container } = renderWithClient(<MasterRequestCreateDialog config={null} onClose={vi.fn()} onSubmitted={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("blocks submission until required fields (e.g. Beat name and Territory) are filled", async () => {
    renderWithClient(<MasterRequestCreateDialog config={{ masterType: "beat", title: "Request New Beat" }} onClose={vi.fn()} onSubmitted={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /submit request/i }));
    expect(screen.getByText(/beat name is required/i)).toBeInTheDocument();
    expect(createRequestMock).not.toHaveBeenCalled();
  });

  it("submits a Beat request end-to-end via the existing create -> duplicate-check -> submit pipeline", async () => {
    const onSubmitted = vi.fn();
    renderWithClient(<MasterRequestCreateDialog config={{ masterType: "beat", title: "Request New Beat" }} onClose={vi.fn()} onSubmitted={onSubmitted} />);

    await userEvent.type(screen.getByPlaceholderText("Beat Name"), "North Loop");
    await userEvent.selectOptions(screen.getByRole("combobox"), "terr-1");
    await userEvent.click(screen.getByRole("button", { name: /submit request/i }));

    await waitFor(() => expect(onSubmitted).toHaveBeenCalled());
    expect(duplicateCheckMock).toHaveBeenCalledWith("beat", expect.objectContaining({ name: "North Loop", territory_id: "terr-1" }));
    expect(createRequestMock).toHaveBeenCalledWith("beat", expect.objectContaining({ name: "North Loop" }));
    expect(submitRequestMock).toHaveBeenCalledWith("req-1");
  });

  it("shows a Hospital field only for Practice Location requests when location_type is hospital, and merges fixedValues into the payload", async () => {
    renderWithClient(
      <MasterRequestCreateDialog
        config={{ masterType: "practice_location", title: "Request New Practice Location", fixedValues: { doctor_id: "doctor-1" } }}
        onClose={vi.fn()}
        onSubmitted={vi.fn()}
      />
    );

    expect(screen.queryByText(/^Hospital$/)).not.toBeInTheDocument();
    const [locationTypeSelect] = screen.getAllByRole("combobox");
    await userEvent.selectOptions(locationTypeSelect, "hospital");
    expect(await screen.findByText(/^Hospital$/)).toBeInTheDocument();

    await userEvent.type(screen.getByPlaceholderText("Clinic / Location Name"), "New Wing");
    await userEvent.click(screen.getByRole("button", { name: /submit request/i }));

    await waitFor(() => expect(createRequestMock).toHaveBeenCalledWith("practice_location", expect.objectContaining({ doctor_id: "doctor-1", clinic_name: "New Wing", location_type: "hospital" })));
  });

  it("switches to duplicate-review mode and still allows creating the request anyway", async () => {
    duplicateCheckMock.mockResolvedValueOnce({ matches: [{ source: "official_master", entity_type: "beat", entity_id: "beat-9", label: "North Loop", reason: "Matching name", score: 90 }] });
    renderWithClient(<MasterRequestCreateDialog config={{ masterType: "beat", title: "Request New Beat" }} onClose={vi.fn()} onSubmitted={vi.fn()} />);

    await userEvent.type(screen.getByPlaceholderText("Beat Name"), "North Loop");
    await userEvent.selectOptions(screen.getByRole("combobox"), "terr-1");
    await userEvent.click(screen.getByRole("button", { name: /submit request/i }));

    expect(await screen.findByText("North Loop")).toBeInTheDocument();
    expect(screen.getByText(/matching name/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /create request anyway/i }));
    await waitFor(() => expect(createRequestMock).toHaveBeenCalled());
  });
});
