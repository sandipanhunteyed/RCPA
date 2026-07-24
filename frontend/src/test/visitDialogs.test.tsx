import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CancelVisitDialog } from "@/components/retailer-visits/CancelVisitDialog";
import { SubmitVisitDialog } from "@/components/retailer-visits/SubmitVisitDialog";

describe("SubmitVisitDialog", () => {
  it("disables confirmation until every requirement is met", () => {
    render(
      <SubmitVisitDialog
        open
        submitting={false}
        onCancel={() => {}}
        onConfirm={() => {}}
        requirements={[
          { key: "checkin", label: "Check-in completed", met: true },
          { key: "product", label: "At least one product observation", met: false },
        ]}
      />
    );
    expect(screen.getByText("At least one product observation")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /confirm submit/i })).toBeDisabled();
  });

  it("enables confirmation once all requirements are met", async () => {
    const onConfirm = vi.fn();
    render(
      <SubmitVisitDialog
        open
        submitting={false}
        onCancel={() => {}}
        onConfirm={onConfirm}
        requirements={[{ key: "content", label: "At least one observation or outcome remark", met: true }]}
      />
    );
    const button = screen.getByRole("button", { name: /confirm submit/i });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("renders nothing when closed", () => {
    const { container } = render(<SubmitVisitDialog open={false} submitting={false} onCancel={() => {}} onConfirm={() => {}} requirements={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("CancelVisitDialog", () => {
  it("requires a reason before the cancel action is enabled", async () => {
    const onConfirm = vi.fn();
    render(<CancelVisitDialog open submitting={false} onCancel={() => {}} onConfirm={onConfirm} />);
    const confirmButton = screen.getByRole("button", { name: /cancel visit/i });
    expect(confirmButton).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/reason/i), "Retailer was closed for the day");
    expect(confirmButton).toBeEnabled();
    await userEvent.click(confirmButton);
    expect(onConfirm).toHaveBeenCalledWith("Retailer was closed for the day");
  });
});
