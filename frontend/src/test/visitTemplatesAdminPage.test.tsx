import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import VisitTemplatesAdminPage from "@/app/admin/visit-templates/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

vi.mock("@/lib/visitMasterOptions", () => ({
  useProducts: () => ({ data: [{ id: "prod-1", name: "Absoliv" }, { id: "prod-2", name: "Doremax" }] }),
  useRetailers: () => ({ data: [] }),
  useDoctors: () => ({ data: [] }),
  useCompetitors: () => ({ data: [] }),
  useHospitals: () => ({ data: [] }),
  useTerritories: () => ({ data: [] }),
  useBeats: () => ({ data: [] }),
}));

const listTemplatesMock = vi.fn();
const detailMock = vi.fn();
const createMock = vi.fn();
const activateMock = vi.fn();
const cloneMock = vi.fn();
const deleteMock = vi.fn();
const updateTemplateMock = vi.fn();
const setActiveProductsMock = vi.fn();

vi.mock("@/lib/visitTemplateApi", () => ({
  listVisitTemplates: () => listTemplatesMock(),
  fetchVisitTemplateDetail: (id: string) => detailMock(id),
  createVisitTemplate: (name: string) => createMock(name),
  activateVisitTemplate: (id: string) => activateMock(id),
  cloneVisitTemplate: (id: string, name?: string) => cloneMock(id, name),
  deleteVisitTemplate: (id: string) => deleteMock(id),
  updateVisitTemplate: (id: string, patch: unknown) => updateTemplateMock(id, patch),
  setVisitTemplateActiveProducts: (id: string, productIds: string[]) => setActiveProductsMock(id, productIds),
}));

function fullTemplate(overrides: Record<string, unknown> = {}) {
  return {
    id: "tpl-1",
    name: "Default Visit Template",
    description: "",
    version: 1,
    is_default: true,
    is_active: true,
    gps_required: false,
    checkin_required: false,
    checkout_required: false,
    minimum_accuracy: null,
    allowed_radius: null,
    radius_behavior: "warn",
    manual_override_allowed: true,
    manual_override_reason_required: false,
    require_visit_outcome: false,
    require_product: false,
    require_doctor_reference: false,
    require_prescription: false,
    allow_duplicate_visit_same_day: true,
    notify_manager_submit: true,
    notify_admin_submit: false,
    notify_mr_approval: false,
    role_visibility: {},
    sections: [{ id: "s1", section_key: "visit_context", label: "Visit Context", description: null, icon: null, sort_order: 1, is_enabled: true, is_collapsible: true, fields: [] }],
    active_products: [],
    ...overrides,
  };
}

describe("VisitTemplatesAdminPage", () => {
  it("prompts to create a default template when none exists yet", async () => {
    listTemplatesMock.mockResolvedValue([]);
    renderWithClient(<VisitTemplatesAdminPage />);

    expect(await screen.findByText(/no visit template exists yet/i)).toBeInTheDocument();
    const createButton = screen.getByRole("button", { name: /create default visit template/i });

    createMock.mockResolvedValueOnce({ id: "tpl-1" });
    activateMock.mockResolvedValueOnce({ id: "tpl-1", name: "Default Visit Template" });
    await userEvent.click(createButton);

    await waitFor(() => expect(createMock).toHaveBeenCalledWith("Default Visit Template"));
    expect(activateMock).toHaveBeenCalledWith("tpl-1");
  });

  it("shows the General tab by default with the template's default/active/version status", async () => {
    listTemplatesMock.mockResolvedValue([{ id: "tpl-1", name: "Default Visit Template", is_default: true, is_active: true, updated_at: "" }]);
    detailMock.mockResolvedValue(fullTemplate());

    renderWithClient(<VisitTemplatesAdminPage />);

    expect(await screen.findByText("Company Default")).toBeInTheDocument();
    expect(screen.getByText("Version 1")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Default Visit Template")).toBeInTheDocument();
  });

  it("clones the template from the General tab and switches to the cloned template", async () => {
    listTemplatesMock.mockResolvedValue([{ id: "tpl-1", name: "Default Visit Template", is_default: true, is_active: true, updated_at: "" }]);
    detailMock.mockImplementation((id: string) => Promise.resolve(fullTemplate({ id, name: id === "tpl-2" ? "Default Visit Template (Copy)" : "Default Visit Template" })));
    cloneMock.mockResolvedValue({ id: "tpl-2", name: "Default Visit Template (Copy)" });

    renderWithClient(<VisitTemplatesAdminPage />);
    await screen.findByText("Company Default");

    await userEvent.click(screen.getByRole("button", { name: /clone/i }));
    await waitFor(() => expect(cloneMock).toHaveBeenCalledWith("tpl-1", "Default Visit Template (Copy)"));
    await waitFor(() => expect(detailMock).toHaveBeenCalledWith("tpl-2"));
  });

  it("navigates between wizard steps and lets an admin save Active Products", async () => {
    listTemplatesMock.mockResolvedValue([{ id: "tpl-1", name: "Default Visit Template", is_default: true, is_active: true, updated_at: "" }]);
    detailMock.mockResolvedValue(fullTemplate());
    setActiveProductsMock.mockResolvedValue({});

    renderWithClient(<VisitTemplatesAdminPage />);
    await screen.findByText("Company Default");

    await userEvent.click(screen.getByRole("button", { name: /products/i }));
    expect(await screen.findByText(/field staff can only log product observations/i)).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText("Absoliv"));
    await userEvent.click(screen.getByRole("button", { name: /save active products/i }));

    await waitFor(() => expect(setActiveProductsMock).toHaveBeenCalledWith("tpl-1", ["prod-1"]));
  });

  it("saves GPS Rules from the Rules step", async () => {
    listTemplatesMock.mockResolvedValue([{ id: "tpl-1", name: "Default Visit Template", is_default: true, is_active: true, updated_at: "" }]);
    detailMock.mockResolvedValue(fullTemplate());
    updateTemplateMock.mockResolvedValue({});

    renderWithClient(<VisitTemplatesAdminPage />);
    await screen.findByText("Company Default");

    await userEvent.click(screen.getByRole("button", { name: /rules/i }));
    await userEvent.click(await screen.findByLabelText(/gps required for this visit type/i));
    await userEvent.click(screen.getByRole("button", { name: /save gps rules/i }));

    await waitFor(() => expect(updateTemplateMock).toHaveBeenCalledWith("tpl-1", expect.objectContaining({ gps_required: true })));
  });

  it("labels an active-but-not-default template as Active, not Inactive", async () => {
    listTemplatesMock.mockResolvedValue([
      { id: "tpl-1", name: "Default Visit Template", is_default: true, is_active: true, updated_at: "2026-01-01T00:00:00Z" },
      { id: "tpl-2", name: "Regional Visit Template", is_default: false, is_active: true, updated_at: "2026-01-02T00:00:00Z" },
      { id: "tpl-3", name: "Old Draft Template", is_default: false, is_active: false, updated_at: "2026-01-03T00:00:00Z" },
    ]);
    detailMock.mockResolvedValue(fullTemplate());

    renderWithClient(<VisitTemplatesAdminPage />);
    await screen.findByText("Default Visit Template");

    expect(screen.getByText("Regional Visit Template").closest("button")).toHaveTextContent("Active");
    expect(screen.getByText("Regional Visit Template").closest("button")).not.toHaveTextContent("Inactive");
    expect(screen.getByText("Old Draft Template").closest("button")).toHaveTextContent("Inactive");
  });

  it("filters the template list by search and by status", async () => {
    const user = userEvent.setup();
    listTemplatesMock.mockResolvedValue([
      { id: "tpl-1", name: "Default Visit Template", is_default: true, is_active: true, updated_at: "2026-01-01T00:00:00Z" },
      { id: "tpl-2", name: "Regional Visit Template", is_default: false, is_active: true, updated_at: "2026-01-02T00:00:00Z" },
      { id: "tpl-3", name: "Old Draft Template", is_default: false, is_active: false, updated_at: "2026-01-03T00:00:00Z" },
    ]);
    detailMock.mockResolvedValue(fullTemplate());

    renderWithClient(<VisitTemplatesAdminPage />);
    await screen.findByText("Default Visit Template");

    await user.type(screen.getByLabelText("Search templates"), "regional");
    expect(screen.queryByText("Default Visit Template")).not.toBeInTheDocument();
    expect(screen.getByText("Regional Visit Template")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Search templates"));
    await user.selectOptions(screen.getByLabelText("Filter by status"), "inactive");
    expect(screen.queryByText("Default Visit Template")).not.toBeInTheDocument();
    expect(screen.getByText("Old Draft Template")).toBeInTheDocument();
  });

  it("deletes a template from the row context menu after confirming", async () => {
    const user = userEvent.setup();
    listTemplatesMock.mockResolvedValue([
      { id: "tpl-1", name: "Default Visit Template", is_default: true, is_active: true, updated_at: "2026-01-01T00:00:00Z" },
      { id: "tpl-2", name: "Regional Visit Template", is_default: false, is_active: true, updated_at: "2026-01-02T00:00:00Z" },
    ]);
    detailMock.mockResolvedValue(fullTemplate());
    deleteMock.mockResolvedValue({});

    renderWithClient(<VisitTemplatesAdminPage />);
    await screen.findByText("Regional Visit Template");

    await user.click(screen.getByRole("button", { name: "More actions for Regional Visit Template" }));
    await user.click(screen.getByRole("button", { name: /delete/i }));
    expect(await screen.findByText('"Regional Visit Template" will be permanently removed. This cannot be undone.')).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete Template" }));
    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith("tpl-2"));
  });
});
