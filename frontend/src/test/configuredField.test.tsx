import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfiguredField } from "@/components/retailer-visits/ConfiguredField";
import type { VisitTemplateField } from "@/types/visitTemplate";

function field(overrides: Partial<VisitTemplateField>): VisitTemplateField {
  return {
    id: "field-1",
    section_id: "section-1",
    field_key: "scheme",
    label: "Scheme",
    placeholder: null,
    help_text: null,
    field_type: "text",
    required: false,
    visible: true,
    readonly: false,
    default_value: null,
    sort_order: 1,
    validation_json: null,
    options_source: "static",
    options_json: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

describe("ConfiguredField", () => {
  it("renders the configured label, placeholder, help text and required marker", () => {
    render(
      <ConfiguredField
        field={field({ label: "Trade Scheme", placeholder: "e.g. 10+1", help_text: "Enter the current scheme", required: true })}
        value=""
        onChange={() => {}}
      />
    );
    expect(screen.getByText("Trade Scheme")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e.g. 10+1")).toBeInTheDocument();
    expect(screen.getByText("Enter the current scheme")).toBeInTheDocument();
    expect(screen.getByText("(required)")).toBeInTheDocument();
  });

  it("calls onChange with the typed value for a text field", async () => {
    const onChange = vi.fn();
    render(<ConfiguredField field={field({ field_type: "text" })} value="" onChange={onChange} />);
    await userEvent.type(screen.getByRole("textbox"), "A");
    expect(onChange).toHaveBeenCalledWith("A");
  });

  it("renders select options from options_json for a static source", () => {
    render(
      <ConfiguredField
        field={field({ field_type: "select", options_source: "static", options_json: [{ value: "in_stock", label: "In Stock" }, { value: "out_of_stock", label: "Out of Stock" }] })}
        value=""
        onChange={() => {}}
      />
    );
    expect(screen.getByRole("option", { name: "In Stock" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Out of Stock" })).toBeInTheDocument();
  });

  it("shows the not-available message for attachment fields instead of an upload control", () => {
    render(<ConfiguredField field={field({ field_type: "attachment", label: "Shelf Photo" })} value={null} onChange={() => {}} />);
    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
  });

  it("disables the input when readonly", () => {
    render(<ConfiguredField field={field({ readonly: true })} value="fixed" onChange={() => {}} />);
    expect(screen.getByRole("textbox")).toBeDisabled();
  });
});
