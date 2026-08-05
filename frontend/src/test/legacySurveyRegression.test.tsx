import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Legacy Survey regression", () => {
  it("keeps the existing /survey navigation entry alongside the new Retailer Visits entry", async () => {
    const source = readFileSync(join(process.cwd(), "src/components/layout/navConfig.ts"), "utf-8");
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

  it("keeps the new My Requests nav entry additive, alongside the untouched Survey and Retailer Visits entries", async () => {
    const source = readFileSync(join(process.cwd(), "src/components/layout/navConfig.ts"), "utf-8");
    expect(source).toMatch(/href:\s*"\/survey"/);
    expect(source).toMatch(/label:\s*"Field Survey"/);
    expect(source).toMatch(/href:\s*"\/retailer-visits"/);
    expect(source).toMatch(/href:\s*"\/master-requests"/);
  });

  it("still exports the Survey master-request modal, scoped to its original five request types", async () => {
    const surveyModalModule = await import("@/components/survey/SurveyMasterRequestModal");
    expect(typeof surveyModalModule.SurveyMasterRequestModal).toBe("function");
    const source = readFileSync(join(process.cwd(), "src/components/survey/SurveyMasterRequestModal.tsx"), "utf-8");
    expect(source).toMatch(/"doctor"\s*\|\s*"retailer"\s*\|\s*"hospital"\s*\|\s*"competitor"\s*\|\s*"territory"/);
  });

  it("keeps the new admin onboarding nav entries (Setup Wizard, System Readiness, Visit Templates) additive, alongside every previously existing entry", async () => {
    const source = readFileSync(join(process.cwd(), "src/components/layout/navConfig.ts"), "utf-8");
    expect(source).toMatch(/href:\s*"\/survey"/);
    expect(source).toMatch(/href:\s*"\/retailer-visits"/);
    expect(source).toMatch(/href:\s*"\/master-requests"/);
    expect(source).toMatch(/href:\s*"\/admin\/masters\?master=/);
    expect(source).toMatch(/href:\s*"\/admin\/templates"/);
    expect(source).toMatch(/href:\s*"\/admin\/users\?tab=/);
    expect(source).toMatch(/href:\s*"\/admin\/setup-wizard"/);
    expect(source).toMatch(/href:\s*"\/admin\/system-readiness"/);
    expect(source).toMatch(/href:\s*"\/admin\/visit-templates"/);
  });
});
