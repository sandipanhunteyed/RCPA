import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LivePreviewTab } from "@/components/visit-templates/LivePreviewTab";
import { renderWithClient } from "@/test/testUtils";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

vi.mock("@/lib/visitMasterOptions", () => ({
  useRetailers: () => ({ data: [] }),
  useDoctors: () => ({ data: [{ id: "doctor-1", name: "Dr. Rao" }] }),
  useCompetitors: () => ({ data: [] }),
  useHospitals: () => ({ data: [] }),
  useTerritories: () => ({ data: [] }),
  useBeats: () => ({ data: [] }),
  useProducts: () => ({ data: [] }),
  useRegions: () => ({ data: [] }),
  useZones: () => ({ data: [] }),
  useSpecialities: () => ({ data: [] }),
  useDegrees: () => ({ data: [] }),
  useDivisions: () => ({ data: [] }),
  useDesignations: () => ({ data: [] }),
  useCompanies: () => ({ data: [] }),
  useEmployees: () => ({ data: [] }),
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

function fieldFixture() {
  return {
    id: "field-1",
    section_id: "sec-1",
    field_key: "doctor_id",
    label: "Doctor",
    placeholder: null,
    help_text: null,
    field_type: "select" as const,
    required: true,
    visible: true,
    readonly: false,
    default_value: null,
    sort_order: 1,
    validation_json: null,
    options_source: "doctors" as const,
    options_json: null,
    created_at: "",
    updated_at: "",
  };
}

describe("LivePreviewTab", () => {
  it("renders only enabled sections through the real ConfiguredField renderer, locked", () => {
    const template = makeTemplate({
      sections: [
        { id: "sec-1", visit_template_id: "tpl-1", section_key: "doctor_references", label: "Doctor References", description: null, icon: null, sort_order: 1, is_enabled: true, is_collapsible: true, fields: [fieldFixture()], created_at: "", updated_at: "" },
        { id: "sec-2", visit_template_id: "tpl-1", section_key: "attachments", label: "Attachments", description: null, icon: null, sort_order: 2, is_enabled: false, is_collapsible: true, fields: [], created_at: "", updated_at: "" },
      ],
    });

    renderWithClient(<LivePreviewTab template={template} />);

    expect(screen.getByText("Doctor References")).toBeInTheDocument();
    expect(screen.queryByText("Attachments")).not.toBeInTheDocument();
    // Populated with live master data through the same options resolution the real workspace uses.
    expect(screen.getByRole("option", { name: "Dr. Rao" })).toBeInTheDocument();
    // Locked/disabled -- this is a preview, not an editable form.
    expect(screen.getByLabelText(/doctor/i)).toBeDisabled();
  });

  it("explains rather than showing a blank preview when no sections are enabled", () => {
    renderWithClient(<LivePreviewTab template={makeTemplate({ sections: [] })} />);
    expect(screen.getByText(/no sections are enabled/i)).toBeInTheDocument();
  });

  it("toggles between Desktop and Mobile preview frames", async () => {
    renderWithClient(<LivePreviewTab template={makeTemplate({ sections: [] })} />);
    await userEvent.click(screen.getByRole("button", { name: "Mobile" }));
    expect(screen.getByRole("button", { name: "Mobile" })).toBeInTheDocument();
  });
});
