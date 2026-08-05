import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ObservationRowShell } from "@/components/retailer-visits/ObservationRowShell";

describe("ObservationRowShell collapse/expand", () => {
  it("collapses by default, hiding the field grid but keeping the title/subtitle summary visible", () => {
    render(
      <ObservationRowShell title="Absovit LC" subtitle="10 units" dirty={false} saving={false} deleting={false} readOnly={false} onSave={vi.fn()} onDelete={vi.fn()}>
        <input aria-label="Stock available" />
      </ObservationRowShell>,
    );
    expect(screen.getByText("Absovit LC")).toBeInTheDocument();
    expect(screen.getByText("10 units")).toBeInTheDocument();
    expect(screen.queryByLabelText("Stock available")).not.toBeInTheDocument();
  });

  it("expands to reveal the field grid on click, and collapses again on a second click", async () => {
    const user = userEvent.setup();
    render(
      <ObservationRowShell title="Absovit LC" dirty={false} saving={false} deleting={false} readOnly={false} onSave={vi.fn()} onDelete={vi.fn()}>
        <input aria-label="Stock available" />
      </ObservationRowShell>,
    );
    const toggle = screen.getByRole("button", { name: /Absovit LC/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Stock available")).toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText("Stock available")).not.toBeInTheDocument();
  });

  it("opens expanded when defaultExpanded is set (newly-added row)", () => {
    render(
      <ObservationRowShell title="New Row" dirty={false} saving={false} deleting={false} readOnly={false} onSave={vi.fn()} onDelete={vi.fn()} defaultExpanded>
        <input aria-label="Stock available" />
      </ObservationRowShell>,
    );
    expect(screen.getByLabelText("Stock available")).toBeInTheDocument();
  });

  it("opens expanded when the row already has unsaved (dirty) changes", () => {
    render(
      <ObservationRowShell title="Edited Row" dirty saving={false} deleting={false} readOnly={false} onSave={vi.fn()} onDelete={vi.fn()}>
        <input aria-label="Stock available" />
      </ObservationRowShell>,
    );
    expect(screen.getByLabelText("Stock available")).toBeInTheDocument();
  });

  it("hides Save/Delete controls in read-only mode regardless of collapse state", () => {
    render(
      <ObservationRowShell title="Locked Row" dirty={false} saving={false} deleting={false} readOnly onSave={vi.fn()} onDelete={vi.fn()}>
        <input aria-label="Stock available" />
      </ObservationRowShell>,
    );
    expect(screen.queryByRole("button", { name: "Remove row" })).not.toBeInTheDocument();
  });
});
