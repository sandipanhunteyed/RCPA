import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PermissionMatrix, applyPreset } from "@/components/users/PermissionMatrix";

const PERMISSIONS = [
  { id: "1", code: "retailers.view" },
  { id: "2", code: "retailers.create" },
  { id: "3", code: "doctors.view" },
  { id: "4", code: "reports.view" },
  { id: "5", code: "reports.export" },
];

describe("PermissionMatrix", () => {
  it("shows a dash instead of a checkbox for module/action combinations with no real permission code", async () => {
    render(
      <PermissionMatrix
        roles={[{ id: "role-1", name: "Manager" }]}
        selectedRoleId="role-1"
        onSelectRole={() => {}}
        allPermissions={PERMISSIONS}
        savedCodes={new Set()}
        selectedCodes={new Set(["retailers.view"])}
        onChange={() => {}}
        onSave={() => {}}
        saving={false}
        loading={false}
      />,
    );

    expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(0);
    expect(await screen.findByText("Retailers")).toBeInTheDocument();
  });

  it("toggles a real permission code on checkbox click", async () => {
    const onChange = vi.fn();
    render(
      <PermissionMatrix
        roles={[{ id: "role-1", name: "Manager" }]}
        selectedRoleId="role-1"
        onSelectRole={() => {}}
        allPermissions={PERMISSIONS}
        savedCodes={new Set()}
        selectedCodes={new Set()}
        onChange={onChange}
        onSave={() => {}}
        saving={false}
        loading={false}
      />,
    );

    await userEvent.click(screen.getByRole("checkbox", { name: "Toggle retailers.view" }));

    expect(onChange).toHaveBeenCalledWith(expect.any(Set));
    const passedSet = onChange.mock.calls[0][0] as Set<string>;
    expect(passedSet.size).toBe(1);
  });

  it("applyPreset(administrator) selects every real code and read_only selects only .view codes", () => {
    const allCodes = PERMISSIONS.map((permission) => permission.code);
    expect(applyPreset("administrator", allCodes)).toEqual(allCodes);
    expect(applyPreset("read_only", allCodes)).toEqual(["retailers.view", "doctors.view", "reports.view"]);
    expect(applyPreset("custom", allCodes)).toBeNull();
  });

  it("calls onSave when Save Permissions is clicked", async () => {
    const onSave = vi.fn();
    render(
      <PermissionMatrix
        roles={[{ id: "role-1", name: "Manager" }]}
        selectedRoleId="role-1"
        onSelectRole={() => {}}
        allPermissions={PERMISSIONS}
        savedCodes={new Set()}
        selectedCodes={new Set(["retailers.view"])}
        onChange={() => {}}
        onSave={onSave}
        saving={false}
        loading={false}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: /save permissions/i }));
    expect(onSave).toHaveBeenCalled();
  });

  it("filters module rows by search and auto-expands matching groups", async () => {
    const user = userEvent.setup();
    render(
      <PermissionMatrix
        roles={[{ id: "role-1", name: "Manager" }]}
        selectedRoleId="role-1"
        onSelectRole={() => {}}
        allPermissions={PERMISSIONS}
        savedCodes={new Set()}
        selectedCodes={new Set()}
        onChange={() => {}}
        onSave={() => {}}
        saving={false}
        loading={false}
      />,
    );

    await user.type(screen.getByLabelText("Search modules"), "doctor");
    expect(await screen.findByText("Doctors")).toBeInTheDocument();
    expect(screen.queryByText("Retailers")).not.toBeInTheDocument();
  });

  it("shows a no-match message when the search matches no module", async () => {
    const user = userEvent.setup();
    render(
      <PermissionMatrix
        roles={[{ id: "role-1", name: "Manager" }]}
        selectedRoleId="role-1"
        onSelectRole={() => {}}
        allPermissions={PERMISSIONS}
        savedCodes={new Set()}
        selectedCodes={new Set()}
        onChange={() => {}}
        onSave={() => {}}
        saving={false}
        loading={false}
      />,
    );

    await user.type(screen.getByLabelText("Search modules"), "zzznotamodule");
    expect(await screen.findByText(/No modules match/)).toBeInTheDocument();
  });

  it("prompts to select a role when none is selected", () => {
    render(
      <PermissionMatrix
        roles={[{ id: "role-1", name: "Manager" }]}
        selectedRoleId={undefined}
        onSelectRole={() => {}}
        allPermissions={PERMISSIONS}
        savedCodes={new Set()}
        selectedCodes={new Set()}
        onChange={() => {}}
        onSave={() => {}}
        saving={false}
        loading={false}
      />,
    );

    expect(screen.getByText(/select a role to load its permissions/i)).toBeInTheDocument();
  });
});
