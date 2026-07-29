import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminAttendancePage from "@/app/admin/attendance/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const fetchAttendanceSummaryMock = vi.fn();
const fetchAttendanceMock = vi.fn();
const markAttendanceMock = vi.fn();

vi.mock("@/lib/attendanceApi", () => ({
  fetchAttendanceSummary: (...args: unknown[]) => fetchAttendanceSummaryMock(...args),
  fetchAttendance: (...args: unknown[]) => fetchAttendanceMock(...args),
  markAttendance: (...args: unknown[]) => markAttendanceMock(...args),
}));

vi.mock("@/lib/visitMasterOptions", () => ({
  useTerritories: () => ({ data: [{ id: "terr-1", name: "North Zone" }] }),
}));

const apiMock = vi.fn();
vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
  pageUrl: (path: string, params: Record<string, unknown> = {}) => `${path}?${new URLSearchParams(params as Record<string, string>).toString()}`,
}));

function mockData() {
  fetchAttendanceSummaryMock.mockResolvedValue({ date: "2026-07-28", present: 3, half_day: 1, on_leave: 0, absent: 0, late: 1, scoped_employees: 5 });
  fetchAttendanceMock.mockResolvedValue({
    items: [
      { id: "a1", company_id: "c1", user_id: "u1", attendance_date: "2026-07-28", status: "present", punch_in_at: "2026-07-28T04:00:00Z", punch_in_latitude: null, punch_in_longitude: null, punch_out_at: null, punch_out_latitude: null, punch_out_longitude: null, total_hours: null, is_late: false, remarks: null, marked_by_user_id: null, user_name: "Asha Rao", marked_by_name: null, created_at: "", updated_at: "" },
    ],
    total: 1,
    page: 1,
    size: 100,
  });
  // Deliberately a different name than the attendance record's user_name -- this list only
  // populates the Employee filter/Mark Attendance picker now, never the table's row name.
  apiMock.mockResolvedValue({ items: [{ id: "u1", name: "Some Other Name", email: "asha@example.com" }], total: 1, page: 1, size: 200 });
}

describe("AdminAttendancePage", () => {
  it("shows the daily summary stat cards and the attendance list", async () => {
    mockData();
    renderWithClient(<AdminAttendancePage />);

    expect((await screen.findAllByText("Asha Rao")).length).toBeGreaterThan(0);
    expect(screen.getByText("3")).toBeInTheDocument(); // Present count
  });

  it("opens the Mark Attendance dialog and submits an override", async () => {
    mockData();
    markAttendanceMock.mockResolvedValue({ id: "a2", status: "on_leave" });
    renderWithClient(<AdminAttendancePage />);

    await screen.findAllByText("Asha Rao");
    await userEvent.click(screen.getByRole("button", { name: /mark attendance/i }));

    const employeeSelects = await screen.findAllByLabelText("Employee");
    await userEvent.selectOptions(employeeSelects[employeeSelects.length - 1], "u1");
    await userEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(markAttendanceMock).toHaveBeenCalled());
    expect(markAttendanceMock.mock.calls[0][0]).toEqual(expect.objectContaining({ user_id: "u1", status: "on_leave" }));
  });
});
