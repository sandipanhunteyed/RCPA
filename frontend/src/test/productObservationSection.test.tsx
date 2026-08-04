import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProductObservationSection } from "@/components/retailer-visits/sections/ProductObservationSection";
import { makeSection, makeVisit } from "@/test/fixtures";
import { renderWithClient } from "@/test/testUtils";

const createMock = vi.fn().mockResolvedValue({});

vi.mock("@/lib/retailerVisitApi", () => ({
  productRowApi: {
    create: (...args: unknown[]) => createMock(...args),
    update: vi.fn().mockResolvedValue({}),
    remove: vi.fn().mockResolvedValue({ ok: true }),
  },
}));

vi.mock("@/lib/productPriceApi", () => ({
  fetchCurrentProductPrice: vi.fn().mockResolvedValue(null),
}));

describe("ProductObservationSection", () => {
  it("lets the user add a product row from the active product list", async () => {
    const visit = makeVisit({ products: [] });
    const section = makeSection({ section_key: "product_observation", fields: [] });
    const activeProducts = [
      { id: "ap-1", product_id: "product-1", product_name: "Absovit LC" },
      { id: "ap-2", product_id: "product-2", product_name: "Doremax" },
    ];

    renderWithClient(<ProductObservationSection visit={visit} section={section} activeProducts={activeProducts} readOnly={false} />);

    await userEvent.selectOptions(screen.getByLabelText(/select a product to add/i), "product-1");
    await userEvent.click(screen.getByRole("button", { name: /add product/i }));

    expect(createMock).toHaveBeenCalledWith("visit-1", { product_id: "product-1" });
  });

  it("excludes products already added to the visit from the add list", () => {
    const visit = makeVisit({
      products: [
        {
          id: "row-1",
          retailer_visit_id: "visit-1",
          product_id: "product-1",
          product_price_id: null,
          stock_available: null,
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
    });
    const section = makeSection({ section_key: "product_observation", fields: [] });
    const activeProducts = [
      { id: "ap-1", product_id: "product-1", product_name: "Absovit LC" },
      { id: "ap-2", product_id: "product-2", product_name: "Doremax" },
    ];

    renderWithClient(<ProductObservationSection visit={visit} section={section} activeProducts={activeProducts} readOnly={false} />);
    expect(screen.queryByRole("option", { name: "Absovit LC" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Doremax" })).toBeInTheDocument();
  });

  it("hides add/edit controls in read-only mode", () => {
    const visit = makeVisit({ products: [] });
    const section = makeSection({ section_key: "product_observation", fields: [] });
    renderWithClient(<ProductObservationSection visit={visit} section={section} activeProducts={[{ id: "ap-1", product_id: "product-1", product_name: "Absovit LC" }]} readOnly />);
    expect(screen.queryByRole("button", { name: /add product/i })).not.toBeInTheDocument();
  });

  it("explains the empty state instead of showing an unexplained blank section when no active products are configured", () => {
    const visit = makeVisit({ products: [] });
    const section = makeSection({ section_key: "product_observation", fields: [] });
    renderWithClient(<ProductObservationSection visit={visit} section={section} activeProducts={[]} readOnly={false} />);
    expect(screen.getByText(/no active products are configured for this visit template\. ask an administrator/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/select a product to add/i)).not.toBeInTheDocument();
  });
});
