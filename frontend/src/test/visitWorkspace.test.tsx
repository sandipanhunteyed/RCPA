import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VisitWorkspace } from "@/components/retailer-visits/VisitWorkspace";
import { makeSection, makeTemplate, makeVisit } from "@/test/fixtures";
import { renderWithClient } from "@/test/testUtils";
import type { VisitTemplateSection } from "@/types/visitTemplate";

vi.mock("@/components/layout/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

vi.mock("@/stores/authStore", () => ({
  useAuthStore: (selector: (state: { user: { id: string; name: string; role: string } }) => unknown) => selector({ user: { id: "user-1", name: "Field Rep", role: "field_staff" } }),
}));

const fetchRetailerVisitMock = vi.fn();
const fetchDefaultVisitTemplateMock = vi.fn();

vi.mock("@/lib/retailerVisitApi", () => ({
  fetchRetailerVisit: (...args: unknown[]) => fetchRetailerVisitMock(...args),
  startVisit: vi.fn(),
  submitVisit: vi.fn(),
  cancelVisit: vi.fn(),
  checkInVisit: vi.fn(),
  checkOutVisit: vi.fn(),
  fetchVisitAudit: vi.fn().mockResolvedValue([]),
  updateRetailerVisit: vi.fn().mockResolvedValue({}),
  productRowApi: { create: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}), remove: vi.fn().mockResolvedValue({ ok: true }) },
  competitorRowApi: { create: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}), remove: vi.fn().mockResolvedValue({ ok: true }) },
  doctorReferenceRowApi: { create: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}), remove: vi.fn().mockResolvedValue({ ok: true }) },
  prescriptionRowApi: { create: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}), remove: vi.fn().mockResolvedValue({ ok: true }) },
}));

vi.mock("@/lib/visitTemplateApi", () => ({
  fetchDefaultVisitTemplate: () => fetchDefaultVisitTemplateMock(),
}));

vi.mock("@/lib/visitMasterOptions", () => ({
  useRetailer: () => ({ data: { id: "retailer-1", name: "Test Retailer" } }),
  useTerritory: () => ({ data: { id: "territory-1", name: "Test Territory" } }),
  useBeat: () => ({ data: null }),
  useUserById: () => ({ data: { id: "user-1", name: "Field Rep" } }),
  useDoctors: () => ({ data: [{ id: "doctor-1", name: "Dr. Asha Rao" }], isLoading: false }),
  useCompetitors: () => ({ data: [{ id: "comp-1", name: "Rival Brand" }] }),
  useProducts: () => ({ data: [{ id: "product-2", name: "Other Product" }] }),
  useCompanies: () => ({ data: [] }),
  useDoctorPracticeLocations: () => ({ data: [], isLoading: false }),
  useTerritories: () => ({ data: [] }),
  useHospitals: () => ({ data: [] }),
}));

vi.mock("@/lib/masterRequestsApi", () => ({
  listMyMasterRequests: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, size: 20 }),
  createMasterRequest: vi.fn(),
  duplicateCheckMasterRequest: vi.fn(),
  submitMasterRequest: vi.fn(),
}));

const ALL_SECTIONS: VisitTemplateSection[] = [
  makeSection({ id: "s-context", section_key: "visit_context", label: "Visit Context", sort_order: 1 }),
  makeSection({ id: "s-product", section_key: "product_observation", label: "Product Observation", sort_order: 2 }),
  makeSection({ id: "s-competitor", section_key: "competitor_observation", label: "Competitor Observation", sort_order: 3 }),
  makeSection({ id: "s-doctor", section_key: "doctor_references", label: "Doctor References", sort_order: 4 }),
  makeSection({ id: "s-prescription", section_key: "prescription_observation", label: "Prescription Observation", sort_order: 5 }),
  makeSection({ id: "s-outcome", section_key: "visit_outcome", label: "Visit Outcome", sort_order: 6 }),
  makeSection({ id: "s-attachments", section_key: "attachments", label: "Attachments", sort_order: 7 }),
];

function fullTemplate() {
  return makeTemplate({
    sections: ALL_SECTIONS,
    active_products: [
      { id: "ap-1", product_id: "product-1", product_name: "Absovit LC" },
      { id: "ap-2", product_id: "product-2", product_name: "Other Product" },
    ],
    attachments_enabled: true,
  });
}

function visitWithOneRowPerSection() {
  return makeVisit({
    status: "draft",
    products: [
      {
        id: "row-product",
        retailer_visit_id: "visit-1",
        product_id: "product-1",
        product_price_id: null,
        stock_available: true,
        current_stock_qty: null,
        monthly_sale_qty: null,
        purchase_qty: null,
        retailer_order_qty: null,
        estimated_prescription_count: null,
        mrp: null,
        ptr: null,
        pts: null,
        scheme: null,
        availability_status: null,
        observation: null,
        custom_values: {},
        row_order: 1,
        created_at: "",
        updated_at: "",
      },
    ],
    competitors: [
      {
        id: "row-competitor",
        retailer_visit_id: "visit-1",
        mapped_product_id: null,
        competitor_product_id: "comp-1",
        competitor_company_id: null,
        brand_name: null,
        pack: null,
        strength: null,
        mrp: null,
        ptr: null,
        pts: null,
        stock_qty: null,
        monthly_sale_qty: null,
        estimated_prescription_count: null,
        scheme: null,
        remarks: null,
        custom_values: {},
        row_order: 1,
        created_at: "",
        updated_at: "",
      },
    ],
    doctor_references: [
      {
        id: "row-doctor",
        retailer_visit_id: "visit-1",
        doctor_id: "doctor-1",
        practice_location_id: null,
        relationship_type: null,
        retailer_feedback: null,
        remarks: null,
        custom_values: {},
        row_order: 1,
        created_at: "",
        updated_at: "",
      },
    ],
    prescriptions: [
      {
        id: "row-prescription",
        retailer_visit_id: "visit-1",
        doctor_id: "doctor-1",
        practice_location_id: null,
        product_id: "product-1",
        competitor_product_id: null,
        estimated_prescription_count: 10,
        period_type: "weekly",
        confidence_level: "high",
        source: null,
        remarks: null,
        custom_values: {},
        row_order: 1,
        created_at: "",
        updated_at: "",
      },
    ],
  });
}

describe("VisitWorkspace runtime rendering", () => {
  it("renders every enabled section with real content: Visit Context, Product/Competitor/Doctor/Prescription Observations, Visit Outcome, Attachments, GPS check-in, and Submit/Cancel actions", async () => {
    fetchRetailerVisitMock.mockResolvedValue(visitWithOneRowPerSection());
    fetchDefaultVisitTemplateMock.mockResolvedValue(fullTemplate());

    renderWithClient(<VisitWorkspace visitId="visit-1" />);

    // VisitContextSection: real retailer/territory names flow through, not placeholders.
    await waitFor(() => expect(screen.getAllByText("Test Retailer").length).toBeGreaterThan(0));
    expect(screen.getByText("Test Territory")).toBeInTheDocument();

    // GpsActionPanel (check-in): visit is a fresh draft, so the "not yet checked in" state renders.
    expect(screen.getByText("GPS Check-in")).toBeInTheDocument();

    // ProductObservationSection: existing row + Add Product control.
    expect(screen.getByRole("button", { name: /add product/i })).toBeInTheDocument();

    // CompetitorObservationSection: existing row + Add Competitor control.
    expect(screen.getByRole("button", { name: /add competitor/i })).toBeInTheDocument();

    // DoctorReferenceSection: Add Doctor Reference control.
    expect(screen.getByRole("button", { name: /add doctor reference/i })).toBeInTheDocument();

    // PrescriptionObservationSection: Add Prescription control.
    expect(screen.getByRole("button", { name: /add prescription/i })).toBeInTheDocument();

    // VisitOutcomeSection: Visit Purpose / Contact Person / Remarks fields.
    expect(screen.getByLabelText(/visit purpose/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/remarks/i)).toBeInTheDocument();

    // AttachmentsSection: only renders because template.attachments_enabled is true here.
    expect(screen.getByText(/attachments are not available yet/i)).toBeInTheDocument();

    // Submit / Cancel actions are present for the owning field user on a draft visit.
    const submitButton = screen.getByRole("button", { name: /submit visit/i });
    await userEvent.click(submitButton);
    expect(await screen.findByText("Submit this visit?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));

    await userEvent.click(screen.getByRole("button", { name: /cancel visit/i }));
    expect(await screen.findByText("Cancel this visit?")).toBeInTheDocument();
  });

  it("shows the section progress nav with Complete / Required / Not started indicators", async () => {
    fetchRetailerVisitMock.mockResolvedValue(makeVisit({ status: "draft" }));
    fetchDefaultVisitTemplateMock.mockResolvedValue(makeTemplate({ sections: ALL_SECTIONS, require_doctor_reference: true }));

    renderWithClient(<VisitWorkspace visitId="visit-1" />);
    await waitFor(() => expect(screen.getByRole("navigation", { name: /visit sections/i })).toBeInTheDocument());

    const nav = screen.getByRole("navigation", { name: /visit sections/i });
    expect(nav).toHaveTextContent("Not started"); // e.g. empty, optional Product Observation
    expect(nav).toHaveTextContent("Required"); // Doctor References, required and empty
    expect(nav).toHaveTextContent("Complete"); // Visit Context, always complete
  });

  it("renders a distinct desktop section stepper landmark alongside the mobile compact nav, both with the same status vocabulary", async () => {
    fetchRetailerVisitMock.mockResolvedValue(makeVisit({ status: "draft" }));
    fetchDefaultVisitTemplateMock.mockResolvedValue(makeTemplate({ sections: ALL_SECTIONS, require_doctor_reference: true }));

    renderWithClient(<VisitWorkspace visitId="visit-1" />);
    const mobileNav = await screen.findByRole("navigation", { name: /visit sections/i });
    const stepperNav = screen.getByRole("navigation", { name: "Visit section stepper" });

    expect(mobileNav).not.toBe(stepperNav);
    expect(stepperNav).toHaveTextContent("Complete");
    expect(stepperNav).toHaveTextContent("Required");
  });

  it("shows an in_progress section indicator once the visit is actively underway, and displays overall completion plus outstanding required sections", async () => {
    fetchRetailerVisitMock.mockResolvedValue(makeVisit({ status: "in_progress", check_in_at: "2026-07-25T09:00:00Z" }));
    fetchDefaultVisitTemplateMock.mockResolvedValue(makeTemplate({ sections: ALL_SECTIONS, require_doctor_reference: true }));

    renderWithClient(<VisitWorkspace visitId="visit-1" />);
    const nav = await screen.findByRole("navigation", { name: /visit sections/i });
    expect(nav).toHaveTextContent("In progress"); // e.g. Competitor Observation: empty, optional, visit underway

    expect(screen.getByText(/visit progress/i)).toBeInTheDocument();
    expect(screen.getByText(/still required before submission/i)).toHaveTextContent("Doctor References");
  });

  it("shows a configuration error instead of a broken workspace when no default template exists", async () => {
    fetchRetailerVisitMock.mockResolvedValue(makeVisit({}));
    fetchDefaultVisitTemplateMock.mockResolvedValue(null);

    renderWithClient(<VisitWorkspace visitId="visit-1" />);
    expect(await screen.findByText(/no active visit template configured/i)).toBeInTheDocument();
  });

  it("locks every section as read-only once the visit is submitted", async () => {
    fetchRetailerVisitMock.mockResolvedValue({ ...visitWithOneRowPerSection(), status: "submitted" });
    fetchDefaultVisitTemplateMock.mockResolvedValue(fullTemplate());

    renderWithClient(<VisitWorkspace visitId="visit-1" />);

    await waitFor(() => expect(screen.getAllByText("Test Retailer").length).toBeGreaterThan(0));
    expect(screen.getByText(/this visit is submitted and is read-only/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add product/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add competitor/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add doctor reference/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add prescription/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /submit visit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cancel visit/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/visit purpose/i)).toBeDisabled();
  });

  it("shows an Order Collected banner once the visit's retailer_order_qty entries were promoted to a real order", async () => {
    fetchRetailerVisitMock.mockResolvedValue({ ...visitWithOneRowPerSection(), status: "submitted", order_reference: "ORD-202607-00026", order_status: "pending" });
    fetchDefaultVisitTemplateMock.mockResolvedValue(fullTemplate());

    renderWithClient(<VisitWorkspace visitId="visit-1" />);

    expect(await screen.findByText("Order Collected")).toBeInTheDocument();
    expect(screen.getByText("ORD-202607-00026")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
  });

  it("shows no Order Collected banner when the visit had no retailer order quantity", async () => {
    fetchRetailerVisitMock.mockResolvedValue({ ...visitWithOneRowPerSection(), status: "submitted", order_reference: null, order_status: null });
    fetchDefaultVisitTemplateMock.mockResolvedValue(fullTemplate());

    renderWithClient(<VisitWorkspace visitId="visit-1" />);

    await waitFor(() => expect(screen.getAllByText("Test Retailer").length).toBeGreaterThan(0));
    expect(screen.queryByText("Order Collected")).not.toBeInTheDocument();
  });
});
