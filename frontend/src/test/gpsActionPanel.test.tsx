import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GpsActionPanel } from "@/components/retailer-visits/GpsActionPanel";
import { makeVisit } from "@/test/fixtures";
import { renderWithClient } from "@/test/testUtils";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

const checkInMock = vi.fn();
const checkOutMock = vi.fn();

vi.mock("@/lib/retailerVisitApi", () => ({
  checkInVisit: (...args: unknown[]) => checkInMock(...args),
  checkOutVisit: (...args: unknown[]) => checkOutMock(...args),
}));

vi.mock("@/lib/visitMasterOptions", () => ({
  useRetailer: () => ({ data: { id: "retailer-1", latitude: "12.9716", longitude: "77.5946" } }),
}));

function baseTemplate(overrides: Partial<VisitTemplateDetail> = {}): VisitTemplateDetail {
  return {
    id: "template-1",
    company_id: "company-1",
    name: "Default",
    description: null,
    is_default: true,
    is_active: true,
    version: 1,
    gps_required: false,
    checkin_required: false,
    checkout_required: false,
    minimum_accuracy: null,
    allowed_radius: null,
    radius_behavior: "warn",
    manual_override_allowed: true,
    manual_override_reason_required: false,
    draft_enabled: true,
    auto_start_after_checkin: false,
    allow_cancel: true,
    allow_duplicate_visit_same_day: true,
    require_visit_outcome: false,
    require_product: false,
    require_doctor_reference: false,
    require_prescription: false,
    attachments_enabled: false,
    max_files: null,
    allowed_extensions: null,
    maximum_size: null,
    photo_required: false,
    notify_manager_submit: true,
    notify_admin_submit: false,
    notify_mr_approval: false,
    show_product_report: true,
    show_doctor_report: true,
    show_competitor_report: true,
    show_gps_report: true,
    role_visibility: {},
    sections: [],
    active_products: [],
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

function mockGeolocation(implementation: (success: PositionCallback, error: PositionErrorCallback) => void) {
  Object.defineProperty(global.navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition: vi.fn(implementation) },
  });
}

describe("GpsActionPanel", () => {
  beforeEach(() => {
    checkInMock.mockReset().mockResolvedValue(makeVisit({ status: "checked_in", check_in_at: "2026-07-24T10:00:00Z" }));
    checkOutMock.mockReset().mockResolvedValue(makeVisit({ status: "checked_in", check_in_at: "2026-07-24T10:00:00Z", check_out_at: "2026-07-24T11:00:00Z" }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("captures location and confirms a successful check-in", async () => {
    mockGeolocation((success) => success({ coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 8, heading: null, speed: null, altitude: null }, timestamp: Date.now() } as GeolocationPosition));

    const visit = makeVisit({ status: "draft" });
    const template = baseTemplate();
    const onSuccess = vi.fn();
    renderWithClient(<GpsActionPanel mode="check-in" visit={visit} template={template} readOnly={false} onSuccess={onSuccess} />);

    await userEvent.click(screen.getByRole("button", { name: /capture current location/i }));
    await waitFor(() => expect(screen.getByText(/12.971600/)).toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: /confirm check-in/i }));
    await waitFor(() => expect(checkInMock).toHaveBeenCalled());
    expect(checkInMock).toHaveBeenCalledWith("visit-1", expect.objectContaining({ latitude: 12.9716, longitude: 77.5946, location_source: "gps" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  it("shows an actionable message when location permission is denied", async () => {
    mockGeolocation((_success, error) => error({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError));

    const visit = makeVisit({ status: "draft" });
    renderWithClient(<GpsActionPanel mode="check-in" visit={visit} template={baseTemplate()} readOnly={false} onSuccess={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /capture current location/i }));
    await waitFor(() => expect(screen.getByText(/permission was denied/i)).toBeInTheDocument());
    expect(checkInMock).not.toHaveBeenCalled();
  });

  it("warns but still allows continuation when accuracy is worse than the configured minimum", async () => {
    mockGeolocation((success) => success({ coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 100, heading: null, speed: null, altitude: null }, timestamp: Date.now() } as GeolocationPosition));

    const visit = makeVisit({ status: "draft" });
    const template = baseTemplate({ minimum_accuracy: 20 });
    renderWithClient(<GpsActionPanel mode="check-in" visit={visit} template={template} readOnly={false} onSuccess={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /capture current location/i }));
    await waitFor(() => expect(screen.getByText(/accuracy is worse than the configured minimum/i)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /confirm check-in/i })).toBeEnabled();
  });

  it("blocks confirmation outside the allowed radius when overrides are not allowed", async () => {
    // ~290km away from the retailer's master location -- well outside any sane radius.
    mockGeolocation((success) => success({ coords: { latitude: 13.0827, longitude: 80.2707, accuracy: 8, heading: null, speed: null, altitude: null }, timestamp: Date.now() } as GeolocationPosition));

    const visit = makeVisit({ status: "draft" });
    const template = baseTemplate({ allowed_radius: 500, radius_behavior: "block", manual_override_allowed: false });
    renderWithClient(<GpsActionPanel mode="check-in" visit={visit} template={template} readOnly={false} onSuccess={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /capture current location/i }));
    await waitFor(() => expect(screen.getByText(/blocked by company policy/i)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /confirm check-in/i })).toBeDisabled();
  });

  it("check-out captures a fresh location independent of the stored check-in coordinates", async () => {
    mockGeolocation((success) => success({ coords: { latitude: 12.99, longitude: 77.6, accuracy: 12, heading: null, speed: null, altitude: null }, timestamp: Date.now() } as GeolocationPosition));

    const visit = makeVisit({ status: "checked_in", check_in_at: "2026-07-24T10:00:00Z", check_in_latitude: "12.9716", check_in_longitude: "77.5946" });
    renderWithClient(<GpsActionPanel mode="check-out" visit={visit} template={baseTemplate()} readOnly={false} onSuccess={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /capture current location/i }));
    await userEvent.click(screen.getByRole("button", { name: /confirm check-out/i }));

    await waitFor(() => expect(checkOutMock).toHaveBeenCalled());
    expect(checkOutMock).toHaveBeenCalledWith("visit-1", expect.objectContaining({ latitude: 12.99, longitude: 77.6 }));
  });
});
