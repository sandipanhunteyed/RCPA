import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Tabs } from "@/components/shared/Tabs";

const items = [
  { key: "users", label: "Users" },
  { key: "roles", label: "Roles", badge: 5 },
  { key: "matrix", label: "Permission Matrix" },
];

describe("Tabs", () => {
  it("marks the active tab with aria-selected and renders a badge", () => {
    render(<Tabs items={items} activeKey="roles" onChange={vi.fn()} />);
    expect(screen.getByRole("tab", { name: /Users/ })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tab", { name: /Roles/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("5")).toBeInTheDocument();
  });

  it("calls onChange with the clicked tab's key", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Tabs items={items} activeKey="users" onChange={onChange} />);
    await user.click(screen.getByRole("tab", { name: /Permission Matrix/ }));
    expect(onChange).toHaveBeenCalledWith("matrix");
  });

  it("exposes all items via role=tablist/tab for keyboard/screen-reader navigation", () => {
    render(<Tabs items={items} activeKey="users" onChange={vi.fn()} />);
    expect(screen.getByRole("tablist")).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
  });
});
