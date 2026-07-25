import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GpsRulesTab } from "@/components/visit-templates/GpsRulesTab";
import { WorkflowTab } from "@/components/visit-templates/WorkflowTab";
import { RoleVisibilityTab } from "@/components/visit-templates/RoleVisibilityTab";
import { NotificationsTab } from "@/components/visit-templates/NotificationsTab";
import { renderWithClient } from "@/test/testUtils";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

const updateTemplateMock = vi.fn();

vi.mock("@/lib/visitTemplateApi", () => ({
  updateVisitTemplate: (id: string, patch: unknown) => updateTemplateMock(id, patch),
}));

function makeTemplate(overrides: Partial<VisitTemplateDetail> = {}): VisitTemplateDetail {
  return {
    id: "tpl-1",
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

describe("GpsRulesTab", () => {
  it("saves GPS required, accuracy, radius, behavior, override and manual-reason together", async () => {
    updateTemplateMock.mockResolvedValue({});
    renderWithClient(<GpsRulesTab template={makeTemplate()} />);

    await userEvent.click(screen.getByLabelText(/gps required for this visit type/i));
    await userEvent.type(screen.getByLabelText("Minimum Accuracy (meters)"), "20");
    await userEvent.type(screen.getByLabelText("Allowed Radius (meters)"), "150");
    await userEvent.selectOptions(screen.getByLabelText(/when outside the allowed radius/i), "block");
    await userEvent.click(screen.getByRole("button", { name: /save gps rules/i }));

    await waitFor(() =>
      expect(updateTemplateMock).toHaveBeenCalledWith("tpl-1", {
        gps_required: true,
        minimum_accuracy: 20,
        allowed_radius: 150,
        radius_behavior: "block",
        manual_override_allowed: true,
        manual_override_reason_required: false,
      })
    );
  });

  it("disables the Manual Reason toggle once Manual Override itself is turned off", async () => {
    renderWithClient(<GpsRulesTab template={makeTemplate({ manual_override_allowed: true })} />);
    await userEvent.click(screen.getByLabelText(/allow manual override/i));
    expect(screen.getByLabelText(/require a manual reason/i)).toBeDisabled();
  });
});

describe("WorkflowTab", () => {
  it("saves all seven workflow flags: check-in, check-out, doctor/product/prescription/outcome required, duplicate visit", async () => {
    updateTemplateMock.mockResolvedValue({});
    renderWithClient(<WorkflowTab template={makeTemplate()} />);

    await userEvent.click(screen.getByLabelText("Check-in Required"));
    await userEvent.click(screen.getByLabelText("Doctor Required"));
    await userEvent.click(screen.getByRole("button", { name: /save workflow rules/i }));

    await waitFor(() =>
      expect(updateTemplateMock).toHaveBeenCalledWith("tpl-1", {
        checkin_required: true,
        checkout_required: false,
        require_doctor_reference: true,
        require_product: false,
        require_prescription: false,
        require_visit_outcome: false,
        allow_duplicate_visit_same_day: true,
      })
    );
  });
});

describe("RoleVisibilityTab", () => {
  it("defaults every action to all three roles when the template has no role_visibility configured yet", () => {
    renderWithClient(<RoleVisibilityTab template={makeTemplate({ role_visibility: {} })} />);
    const editCheckboxes = screen.getAllByLabelText(/can edit visit/i);
    expect(editCheckboxes.every((box) => (box as HTMLInputElement).checked)).toBe(true);
  });

  it("removing MR from the Edit action marks MR as Readonly and saves the updated matrix", async () => {
    updateTemplateMock.mockResolvedValue({});
    renderWithClient(<RoleVisibilityTab template={makeTemplate({ role_visibility: { edit: ["admin", "manager", "field_staff"] } })} />);

    await userEvent.click(screen.getByLabelText("MR can edit visit"));
    expect(screen.getByText("Readonly")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /save role visibility/i }));
    await waitFor(() =>
      expect(updateTemplateMock).toHaveBeenCalledWith(
        "tpl-1",
        expect.objectContaining({ role_visibility: expect.objectContaining({ edit: ["admin", "manager"] }) })
      )
    );
  });
});

describe("NotificationsTab", () => {
  it("saves Manager/Admin submit notifications and MR approval notification together", async () => {
    updateTemplateMock.mockResolvedValue({});
    renderWithClient(<NotificationsTab template={makeTemplate({ notify_manager_submit: true, notify_admin_submit: false, notify_mr_approval: false })} />);

    await userEvent.click(screen.getByLabelText(/notify admins/i));
    await userEvent.click(screen.getByRole("button", { name: /save notifications/i }));

    await waitFor(() =>
      expect(updateTemplateMock).toHaveBeenCalledWith("tpl-1", { notify_manager_submit: true, notify_admin_submit: true, notify_mr_approval: false })
    );
  });
});
