import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SectionsTab } from "@/components/visit-templates/SectionsTab";
import { renderWithClient } from "@/test/testUtils";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

const updateSectionMock = vi.fn();
const reorderSectionsMock = vi.fn();

vi.mock("@/lib/visitTemplateApi", () => ({
  updateVisitTemplateSection: (templateId: string, sectionId: string, patch: unknown) => updateSectionMock(templateId, sectionId, patch),
  reorderVisitTemplateSections: (templateId: string, sections: unknown) => reorderSectionsMock(templateId, sections),
}));

function makeTemplate(): VisitTemplateDetail {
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
    sections: [
      { id: "sec-1", visit_template_id: "tpl-1", section_key: "visit_context", label: "Visit Context", description: null, icon: "map-pin", sort_order: 1, is_enabled: true, is_collapsible: true, fields: [], created_at: "", updated_at: "" },
      { id: "sec-2", visit_template_id: "tpl-1", section_key: "product_observation", label: "Product Observation", description: null, icon: "package", sort_order: 2, is_enabled: true, is_collapsible: true, fields: [], created_at: "", updated_at: "" },
    ],
    active_products: [],
    created_at: "",
    updated_at: "",
  };
}

describe("SectionsTab", () => {
  it("toggles a section's enabled state", async () => {
    updateSectionMock.mockResolvedValue({});
    renderWithClient(<SectionsTab template={makeTemplate()} />);

    const disableButtons = screen.getAllByRole("button", { name: "Disable" });
    await userEvent.click(disableButtons[0]);

    await waitFor(() => expect(updateSectionMock).toHaveBeenCalledWith("tpl-1", "sec-1", { is_enabled: false }));
  });

  it("renames a section and saves label/description/icon together", async () => {
    updateSectionMock.mockResolvedValue({});
    renderWithClient(<SectionsTab template={makeTemplate()} />);

    const labelInput = screen.getByLabelText("Label", { selector: "#section-label-sec-1" }) as HTMLInputElement;
    await userEvent.clear(labelInput);
    await userEvent.type(labelInput, "Visit Details");

    const saveButtons = screen.getAllByRole("button", { name: "Save" });
    await userEvent.click(saveButtons[0]);

    await waitFor(() => expect(updateSectionMock).toHaveBeenCalledWith("tpl-1", "sec-1", { label: "Visit Details", description: null, icon: "map-pin" }));
  });

  it("moves a section down, reordering sort_order for both affected sections", async () => {
    reorderSectionsMock.mockResolvedValue([]);
    renderWithClient(<SectionsTab template={makeTemplate()} />);

    await userEvent.click(screen.getByLabelText("Move Visit Context down"));

    await waitFor(() =>
      expect(reorderSectionsMock).toHaveBeenCalledWith("tpl-1", [
        { section_id: "sec-2", sort_order: 1 },
        { section_id: "sec-1", sort_order: 2 },
      ])
    );
  });

  it("toggles the collapsible flag independently of the other fields", async () => {
    updateSectionMock.mockResolvedValue({});
    renderWithClient(<SectionsTab template={makeTemplate()} />);

    const collapsibleToggles = screen.getAllByLabelText(/collapsible in the visit workspace/i);
    await userEvent.click(collapsibleToggles[0]);

    await waitFor(() => expect(updateSectionMock).toHaveBeenCalledWith("tpl-1", "sec-1", { is_collapsible: false }));
  });
});
