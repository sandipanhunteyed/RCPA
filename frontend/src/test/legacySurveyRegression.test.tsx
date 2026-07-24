import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Legacy Survey regression", () => {
  it("keeps the existing /survey navigation entry alongside the new Retailer Visits entry", async () => {
    const source = readFileSync(join(process.cwd(), "src/components/layout/AppShell.tsx"), "utf-8");
    expect(source).toMatch(/href:\s*"\/survey"/);
    expect(source).toMatch(/label:\s*"Field Survey"/);
    expect(source).toMatch(/href:\s*"\/retailer-visits"/);
  });

  it("still exports the legacy survey page component", async () => {
    const surveyPageModule = await import("@/app/survey/page");
    expect(typeof surveyPageModule.default).toBe("function");
  });

  it("keeps the retailer-visit workbook separate from the legacy survey export helpers", async () => {
    const apiModule = await import("@/lib/api");
    expect(typeof apiModule.downloadSurveyWorkbookExport).toBe("function");
    expect(typeof apiModule.downloadSurveyWorkbookSample).toBe("function");
  });
});
