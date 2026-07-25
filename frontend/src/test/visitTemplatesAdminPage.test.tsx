import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import VisitTemplatesAdminPage from "@/app/admin/visit-templates/page";
import { renderWithClient } from "@/test/testUtils";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

vi.mock("@/lib/visitMasterOptions", () => ({
  useProducts: () => ({ data: [{ id: "prod-1", name: "Absoliv" }, { id: "prod-2", name: "Doremax" }] }),
}));

const listTemplatesMock = vi.fn();
const detailMock = vi.fn();
const createMock = vi.fn();
const activateMock = vi.fn();
const setActiveProductsMock = vi.fn();

vi.mock("@/lib/visitTemplateApi", () => ({
  listVisitTemplates: () => listTemplatesMock(),
  fetchVisitTemplateDetail: (id: string) => detailMock(id),
  createVisitTemplate: (name: string) => createMock(name),
  activateVisitTemplate: (id: string) => activateMock(id),
  setVisitTemplateActiveProducts: (id: string, productIds: string[]) => setActiveProductsMock(id, productIds),
}));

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

  it("lets an admin select a template and save active products", async () => {
    listTemplatesMock.mockResolvedValue([{ id: "tpl-1", name: "Default Visit Template", is_default: true, is_active: true, updated_at: "" }]);
    detailMock.mockResolvedValue({
      id: "tpl-1",
      name: "Default Visit Template",
      is_default: true,
      is_active: true,
      sections: [{ id: "s1", section_key: "visit_context", is_enabled: true }],
      active_products: [],
    });
    setActiveProductsMock.mockResolvedValue({});

    renderWithClient(<VisitTemplatesAdminPage />);

    expect(await screen.findByText("Company Default")).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("Absoliv"));
    await userEvent.click(screen.getByRole("button", { name: /save active products/i }));

    await waitFor(() => expect(setActiveProductsMock).toHaveBeenCalledWith("tpl-1", ["prod-1"]));
  });
});
