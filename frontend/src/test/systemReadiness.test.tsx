import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useCanCreateVisit, useSystemReadiness } from "@/lib/systemReadiness";

const apiMock = vi.fn();

vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
  pageUrl: (path: string, params: Record<string, unknown>) => `${path}?${new URLSearchParams(params as Record<string, string>).toString()}`,
}));

const fetchDefaultVisitTemplateMock = vi.fn();
vi.mock("@/lib/visitTemplateApi", () => ({
  fetchDefaultVisitTemplate: () => fetchDefaultVisitTemplateMock(),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function mockCountEndpoints(overrides: Record<string, number> = {}) {
  const totals: Record<string, number> = {
    "/territories": 5,
    "/beats": 0,
    "/retailers": 12,
    "/doctors": 0,
    "/competitors": 3,
    "/hospitals": 2,
    "/users": 4,
    "/products": 12,
    ...overrides,
  };
  apiMock.mockImplementation(async (url: string) => {
    const endpoint = url.split("?")[0];
    if (endpoint === "/roles") return { items: [{ id: "role-1", name: "Admin" }], total: 1 };
    if (endpoint.startsWith("/roles/")) return [{ id: "perm-1", code: "master_requests.create" }];
    const total = totals[endpoint] ?? 0;
    return { items: [], total, page: 1, size: 1 };
  });
}

describe("useSystemReadiness", () => {
  it("reports ready with a healthy configuration (template + active products + core masters present)", async () => {
    fetchDefaultVisitTemplateMock.mockResolvedValue({ id: "tpl-1", name: "Default", active_products: [{ id: "ap-1", product_id: "p1", product_name: "A" }] });
    mockCountEndpoints({ "/beats": 3, "/doctors": 5 });

    const { result } = renderHook(() => useSystemReadiness(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.overallReady).toBe(true);
    expect(result.current.blockingIssues).toEqual([]);
    const territories = result.current.items.find((item) => item.key === "territories");
    expect(territories?.status).toBe("ready");
    expect(territories?.detail).toContain("5 territories");
  });

  it("marks Beats and Doctors as warnings (non-blocking) when zero, matching the ⚠ examples from the spec", async () => {
    fetchDefaultVisitTemplateMock.mockResolvedValue({ id: "tpl-1", name: "Default", active_products: [{ id: "ap-1", product_id: "p1", product_name: "A" }] });
    mockCountEndpoints(); // beats: 0, doctors: 0 by default

    const { result } = renderHook(() => useSystemReadiness(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.items.find((item) => item.key === "beats")?.status).toBe("warning");
    expect(result.current.items.find((item) => item.key === "doctors")?.status).toBe("warning");
    expect(result.current.overallReady).toBe(true); // warnings never block
  });

  it("blocks readiness and marks Active Products as not_configured when no default template exists", async () => {
    fetchDefaultVisitTemplateMock.mockResolvedValue(null);
    mockCountEndpoints();

    const { result } = renderHook(() => useSystemReadiness(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.overallReady).toBe(false);
    const template = result.current.items.find((item) => item.key === "visit_template");
    const activeProducts = result.current.items.find((item) => item.key === "active_products");
    expect(template?.status).toBe("missing");
    expect(activeProducts?.status).toBe("not_configured");
    expect(result.current.blockingIssues.map((item) => item.key)).toContain("visit_template");
  });

  it("blocks readiness when a template exists but has zero active products", async () => {
    fetchDefaultVisitTemplateMock.mockResolvedValue({ id: "tpl-1", name: "Default", active_products: [] });
    mockCountEndpoints();

    const { result } = renderHook(() => useSystemReadiness(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.blockingIssues.map((item) => item.key)).toContain("active_products");
  });

  it("blocks readiness when there are no territories or no retailers", async () => {
    fetchDefaultVisitTemplateMock.mockResolvedValue({ id: "tpl-1", name: "Default", active_products: [{ id: "ap-1", product_id: "p1", product_name: "A" }] });
    mockCountEndpoints({ "/territories": 0, "/retailers": 0 });

    const { result } = renderHook(() => useSystemReadiness(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.blockingIssues.map((item) => item.key).sort()).toEqual(["retailers", "territories"]);
  });
});

describe("useCanCreateVisit", () => {
  it("mirrors useSystemReadiness's blocking issues for visit-creation gating", async () => {
    fetchDefaultVisitTemplateMock.mockResolvedValue(null);
    mockCountEndpoints();

    const { result } = renderHook(() => useCanCreateVisit(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.canCreate).toBe(false);
    expect(result.current.blockingIssues.length).toBeGreaterThan(0);
  });
});
