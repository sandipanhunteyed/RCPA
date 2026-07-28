import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AttendancePage from "@/app/attendance/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const punchInMock = vi.fn();
const punchOutMock = vi.fn();
const fetchMyAttendanceMock = vi.fn();

vi.mock("@/lib/attendanceApi", () => ({
  punchIn: (...args: unknown[]) => punchInMock(...args),
  punchOut: (...args: unknown[]) => punchOutMock(...args),
  fetchMyAttendance: (...args: unknown[]) => fetchMyAttendanceMock(...args),
}));

function mockGeolocation(implementation: (success: PositionCallback, error: PositionErrorCallback) => void) {
  Object.defineProperty(global.navigator, "geolocation", { configurable: true, value: { getCurrentPosition: vi.fn(implementation) } });
}

describe("AttendancePage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows Start Day enabled and End Day disabled when nothing has been punched today", async () => {
    fetchMyAttendanceMock.mockResolvedValue({ items: [], total: 0, page: 1, size: 31 });
    renderWithClient(<AttendancePage />);

    expect(await screen.findByRole("button", { name: /start day/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /end day/i })).toBeDisabled();
  });

  it("captures location and punches in when Start Day is tapped", async () => {
    fetchMyAttendanceMock.mockResolvedValue({ items: [], total: 0, page: 1, size: 31 });
    punchInMock.mockResolvedValue({ id: "a1", status: "present", punch_in_at: "2026-07-28T04:00:00Z", punch_out_at: null });
    mockGeolocation((success) => success({ coords: { latitude: 12.9, longitude: 77.5, accuracy: 8, heading: null, speed: null, altitude: null }, timestamp: Date.now() } as GeolocationPosition));

    renderWithClient(<AttendancePage />);
    await userEvent.click(await screen.findByRole("button", { name: /start day/i }));

    await waitFor(() => expect(punchInMock).toHaveBeenCalled());
    expect(punchInMock.mock.calls[0][0]).toEqual(expect.objectContaining({ latitude: 12.9, longitude: 77.5, location_source: "gps" }));
  });

  it("disables Start Day once already punched in today, and enables End Day", async () => {
    const todayIso = new Date().toLocaleDateString("en-CA");
    fetchMyAttendanceMock.mockResolvedValue({
      items: [{ id: "a1", company_id: "c1", user_id: "u1", attendance_date: todayIso, status: "present", punch_in_at: "2026-07-28T04:00:00Z", punch_in_latitude: null, punch_in_longitude: null, punch_out_at: null, punch_out_latitude: null, punch_out_longitude: null, total_hours: null, is_late: false, remarks: null, marked_by_user_id: null, created_at: "", updated_at: "" }],
      total: 1,
      page: 1,
      size: 31,
    });

    renderWithClient(<AttendancePage />);

    // The button renders immediately, then flips to disabled once today's punched-in record loads --
    // poll for that state instead of asserting on the very first (pre-fetch) render.
    await waitFor(() => expect(screen.getByRole("button", { name: /start day/i })).toBeDisabled());
    expect(screen.getByRole("button", { name: /end day/i })).toBeEnabled();
  });
});
