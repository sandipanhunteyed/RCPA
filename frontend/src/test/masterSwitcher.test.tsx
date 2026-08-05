import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MasterSwitcher, MASTER_CATEGORIES } from "@/components/masters/MasterSwitcher";
import { MASTER_KEYS } from "@/lib/masterRegistry";

describe("MasterSwitcher category coverage", () => {
  it("places every registry master key into exactly one category, with no gaps or duplicates", () => {
    const allCategorized = MASTER_CATEGORIES.flatMap((category) => category.masters);
    expect(new Set(allCategorized).size).toBe(allCategorized.length);
    expect([...allCategorized].sort()).toEqual([...MASTER_KEYS].sort());
  });
});

describe("MasterSwitcher interaction", () => {
  it("opens on the category that owns the active master", () => {
    render(<MasterSwitcher active="doctors" onSelect={vi.fn()} />);
    expect(screen.getByRole("tab", { name: "Medical" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Doctors" })).toBeInTheDocument();
  });

  it("switches category tabs without changing the active master", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<MasterSwitcher active="territories" onSelect={onSelect} />);
    await user.click(screen.getByRole("tab", { name: "Commercial" }));
    expect(screen.getByRole("button", { name: "Products" })).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("calls onSelect and clears the search box when a search result is picked", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<MasterSwitcher active="territories" onSelect={onSelect} />);
    const input = screen.getByLabelText("Search masters");
    await user.type(input, "competitor");
    await user.click(screen.getByRole("button", { name: "Competitors" }));
    expect(onSelect).toHaveBeenCalledWith("competitors");
    expect(input).toHaveValue("");
  });

  it("shows a no-match message for a query with no results", async () => {
    const user = userEvent.setup();
    render(<MasterSwitcher active="territories" onSelect={vi.fn()} />);
    await user.type(screen.getByLabelText("Search masters"), "zzzznotfound");
    expect(await screen.findByText(/No masters match/)).toBeInTheDocument();
  });
});
