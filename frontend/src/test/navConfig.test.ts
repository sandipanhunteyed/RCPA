import { describe, expect, it } from "vitest";
import { isNavItemActive, isRoleAllowed, parseNavHref } from "@/components/layout/navConfig";

describe("parseNavHref / isNavItemActive", () => {
  it("splits pathname and query params", () => {
    const { pathname, params } = parseNavHref("/admin/masters?master=retailers");
    expect(pathname).toBe("/admin/masters");
    expect(params.get("master")).toBe("retailers");
  });

  it("matches a query-param route only when both pathname and params agree", () => {
    const params = new URLSearchParams("master=retailers");
    expect(isNavItemActive("/admin/masters?master=retailers", "/admin/masters", params)).toBe(true);
    expect(isNavItemActive("/admin/masters?master=doctors", "/admin/masters", params)).toBe(false);
    expect(isNavItemActive("/admin/masters?master=retailers", "/admin/other", params)).toBe(false);
  });

  it("matches a plain route with no query params regardless of extra params present", () => {
    const params = new URLSearchParams("foo=bar");
    expect(isNavItemActive("/admin/dashboard", "/admin/dashboard", params)).toBe(true);
  });
});

describe("isRoleAllowed", () => {
  it("allows any role when no restriction is set", () => {
    expect(isRoleAllowed("field_staff", undefined)).toBe(true);
    expect(isRoleAllowed(undefined, undefined)).toBe(true);
  });

  it("restricts to the listed roles", () => {
    expect(isRoleAllowed("manager", ["admin", "manager"])).toBe(true);
    expect(isRoleAllowed("field_staff", ["admin", "manager"])).toBe(false);
  });

  it("always allows super_admin, even for restricted items", () => {
    expect(isRoleAllowed("super_admin", ["admin"])).toBe(true);
  });

  it("denies an undefined role when the item is restricted", () => {
    expect(isRoleAllowed(undefined, ["admin"])).toBe(false);
  });
});
