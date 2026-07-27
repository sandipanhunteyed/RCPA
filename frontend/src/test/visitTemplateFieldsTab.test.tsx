import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SectionFieldsManager } from "@/components/visit-templates/SectionFieldsManager";
import { renderWithClient } from "@/test/testUtils";
import type { VisitTemplateDetail } from "@/types/visitTemplate";

const createFieldMock = vi.fn();
const updateFieldMock = vi.fn();
const deleteFieldMock = vi.fn();
const reorderFieldsMock = vi.fn();

vi.mock("@/lib/visitTemplateApi", () => ({
  createVisitTemplateField: (templateId: string, sectionId: string, data: unknown) => createFieldMock(templateId, sectionId, data),
  updateVisitTemplateField: (fieldId: string, patch: unknown) => updateFieldMock(fieldId, patch),
  deleteVisitTemplateField: (fieldId: string) => deleteFieldMock(fieldId),
  reorderVisitTemplateFields: (templateId: string, fields: unknown) => reorderFieldsMock(templateId, fields),
}));

function makeField(overrides: Partial<VisitTemplateDetail["sections"][number]["fields"][number]> = {}) {
  return {
    id: "field-1",
    section_id: "sec-1",
    field_key: "scheme",
    label: "Scheme",
    placeholder: null,
    help_text: null,
    field_type: "text" as const,
    required: false,
    visible: true,
    readonly: false,
    default_value: null,
    sort_order: 1,
    validation_json: null,
    options_source: "static" as const,
    options_json: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

function makeTemplate(fields = [makeField()]): VisitTemplateDetail {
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
      { id: "sec-1", visit_template_id: "tpl-1", section_key: "visit_outcome", label: "Visit Outcome", description: null, icon: null, sort_order: 1, is_enabled: true, is_collapsible: true, fields, created_at: "", updated_at: "" },
    ],
    active_products: [],
    created_at: "",
    updated_at: "",
  };
}

describe("SectionFieldsManager", () => {
  it("opens the Add Field drawer and creates a field scoped to the section", async () => {
    createFieldMock.mockResolvedValue({});
    renderWithClient(<SectionFieldsManager template={makeTemplate([])} sectionKey="visit_outcome" />);

    await userEvent.click(screen.getByRole("button", { name: /add field/i }));
    await userEvent.type(screen.getByLabelText("Label"), "Stock Available");
    await userEvent.type(screen.getByLabelText("Field Key"), "stock_available");
    await userEvent.click(screen.getByRole("button", { name: /save field/i }));

    await waitFor(() =>
      expect(createFieldMock).toHaveBeenCalledWith("tpl-1", "sec-1", expect.objectContaining({ field_key: "stock_available", label: "Stock Available", field_type: "text" }))
    );
  });

  it("opens Edit prefilled with the existing field's values and saves an update", async () => {
    updateFieldMock.mockResolvedValue({});
    renderWithClient(<SectionFieldsManager template={makeTemplate([makeField({ label: "Scheme", field_key: "scheme", required: true })])} sectionKey="visit_outcome" />);

    await userEvent.click(screen.getByRole("button", { name: /edit/i }));
    expect(screen.getByDisplayValue("Scheme")).toBeInTheDocument();
    expect((screen.getByLabelText("Field Key") as HTMLInputElement).disabled).toBe(true);

    await userEvent.clear(screen.getByLabelText("Label"));
    await userEvent.type(screen.getByLabelText("Label"), "Scheme Details");
    await userEvent.click(screen.getByRole("button", { name: /save field/i }));

    await waitFor(() => expect(updateFieldMock).toHaveBeenCalledWith("field-1", expect.objectContaining({ label: "Scheme Details" })));
  });

  it("duplicates a field with a derived unique field_key", async () => {
    createFieldMock.mockResolvedValue({});
    renderWithClient(<SectionFieldsManager template={makeTemplate([makeField({ label: "Scheme", field_key: "scheme" })])} sectionKey="visit_outcome" />);

    await userEvent.click(screen.getByRole("button", { name: /duplicate/i }));

    await waitFor(() => expect(createFieldMock).toHaveBeenCalledWith("tpl-1", "sec-1", expect.objectContaining({ field_key: "scheme_copy", label: "Scheme (Copy)" })));
  });

  it("deletes a field after confirming", async () => {
    deleteFieldMock.mockResolvedValue({ ok: true });
    renderWithClient(<SectionFieldsManager template={makeTemplate([makeField({ label: "Scheme" })])} sectionKey="visit_outcome" />);

    await userEvent.click(screen.getByRole("button", { name: /delete/i }));
    expect(await screen.findByText(/delete field\?/i)).toBeInTheDocument();
    const deleteButtons = screen.getAllByRole("button", { name: "Delete" });
    await userEvent.click(deleteButtons[deleteButtons.length - 1]);

    await waitFor(() => expect(deleteFieldMock).toHaveBeenCalledWith("field-1"));
  });

  it("moves a field up/down within its section via reorder", async () => {
    reorderFieldsMock.mockResolvedValue([]);
    const fields = [makeField({ id: "field-1", label: "First", sort_order: 1 }), makeField({ id: "field-2", label: "Second", field_key: "second", sort_order: 2 })];
    renderWithClient(<SectionFieldsManager template={makeTemplate(fields)} sectionKey="visit_outcome" />);

    const downButtons = screen.getAllByLabelText(/move first down/i);
    await userEvent.click(downButtons[0]);

    await waitFor(() =>
      expect(reorderFieldsMock).toHaveBeenCalledWith("tpl-1", [
        { field_id: "field-2", sort_order: 1 },
        { field_id: "field-1", sort_order: 2 },
      ])
    );
  });

  it("explains rather than showing a blank list when the section has no fields yet", () => {
    renderWithClient(<SectionFieldsManager template={makeTemplate([])} sectionKey="visit_outcome" />);
    expect(screen.getByText(/no fields configured yet/i)).toBeInTheDocument();
  });
});
