import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.fn();

vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
  pageUrl: (path: string, params: Record<string, unknown>) => `${path}?${new URLSearchParams(params as Record<string, string>).toString()}`,
}));

describe("fetchDefaultVisitTemplate", () => {
  beforeEach(() => {
    apiMock.mockReset();
  });

  it("returns null when the company has no active default template, without inventing one", async () => {
    apiMock.mockResolvedValueOnce({ items: [{ id: "t1", is_default: false, is_active: true }], total: 1, page: 1, size: 100 });
    const { fetchDefaultVisitTemplate } = await import("@/lib/visitTemplateApi");
    const result = await fetchDefaultVisitTemplate();
    expect(result).toBeNull();
    expect(apiMock).toHaveBeenCalledTimes(1);
  });

  it("fetches the full detail for whichever template is both default and active", async () => {
    apiMock
      .mockResolvedValueOnce({ items: [{ id: "t1", is_default: false, is_active: true }, { id: "t2", is_default: true, is_active: true }], total: 2, page: 1, size: 100 })
      .mockResolvedValueOnce({ id: "t2", sections: [] });
    const { fetchDefaultVisitTemplate } = await import("@/lib/visitTemplateApi");
    const result = await fetchDefaultVisitTemplate();
    expect(result).toEqual({ id: "t2", sections: [] });
    expect(apiMock).toHaveBeenNthCalledWith(2, "/visit-templates/t2");
  });

  it("ignores a default template that is inactive", async () => {
    apiMock.mockResolvedValueOnce({ items: [{ id: "t3", is_default: true, is_active: false }], total: 1, page: 1, size: 100 });
    const { fetchDefaultVisitTemplate } = await import("@/lib/visitTemplateApi");
    const result = await fetchDefaultVisitTemplate();
    expect(result).toBeNull();
  });
});
