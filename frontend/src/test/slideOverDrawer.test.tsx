import { describe, expect, it, vi } from "vitest";
import { render, screen, waitForElementToBeRemoved } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SlideOverDrawer } from "@/components/shared/SlideOverDrawer";

describe("SlideOverDrawer", () => {
  it("renders nothing when closed", () => {
    render(<SlideOverDrawer open={false} title="Edit Item" onClose={vi.fn()}>Body</SlideOverDrawer>);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders the title, description, and children when open", () => {
    render(
      <SlideOverDrawer open title="Edit Item" description="Some helper text" onClose={vi.fn()}>
        <p>Drawer body</p>
      </SlideOverDrawer>,
    );
    expect(screen.getByRole("dialog", { name: "Edit Item" })).toBeInTheDocument();
    expect(screen.getByText("Some helper text")).toBeInTheDocument();
    expect(screen.getByText("Drawer body")).toBeInTheDocument();
  });

  it("calls onClose on Escape and via the close button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SlideOverDrawer open title="Edit Item" onClose={onClose}>Body</SlideOverDrawer>);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByLabelText("Close"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("applies the requested width token", () => {
    render(<SlideOverDrawer open title="Wide Drawer" onClose={vi.fn()} width="xl">Body</SlideOverDrawer>);
    expect(screen.getByRole("dialog")).toHaveClass("max-w-5xl");
  });

  it("defaults to the historical md width when no width prop is given", () => {
    render(<SlideOverDrawer open title="Default Drawer" onClose={vi.fn()}>Body</SlideOverDrawer>);
    expect(screen.getByRole("dialog")).toHaveClass("max-w-xl");
  });

  it("removes the dialog from the DOM after close", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(<SlideOverDrawer open title="Edit Item" onClose={onClose}>Body</SlideOverDrawer>);
    await user.keyboard("{Escape}");
    rerender(<SlideOverDrawer open={false} title="Edit Item" onClose={onClose}>Body</SlideOverDrawer>);
    await waitForElementToBeRemoved(() => screen.queryByRole("dialog"));
  });
});
