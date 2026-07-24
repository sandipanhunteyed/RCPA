import { describe, expect, it } from "vitest";
import { estimateHaversineMeters, evaluateAccuracy, evaluateRadius, geoErrorMessage } from "@/lib/geo";

describe("geo evaluation helpers", () => {
  it("treats accuracy within the configured minimum as ok", () => {
    expect(evaluateAccuracy(10, 20)).toBe("ok");
  });

  it("flags accuracy worse than the configured minimum as low_accuracy", () => {
    expect(evaluateAccuracy(45, 20)).toBe("low_accuracy");
  });

  it("treats accuracy as ok when no minimum is configured", () => {
    expect(evaluateAccuracy(999, null)).toBe("ok");
  });

  it("returns unknown accuracy when no capture exists yet", () => {
    expect(evaluateAccuracy(null, 20)).toBe("unknown");
  });

  it("warns when outside the allowed radius and behavior is warn", () => {
    expect(evaluateRadius(500, 200, "warn")).toBe("warn");
  });

  it("blocks when outside the allowed radius and behavior is block", () => {
    expect(evaluateRadius(500, 200, "block")).toBe("block");
  });

  it("is ok within the allowed radius", () => {
    expect(evaluateRadius(150, 200, "block")).toBe("ok");
  });

  it("is ok when no radius policy is configured", () => {
    expect(evaluateRadius(10000, null, "block")).toBe("ok");
  });

  it("estimates distance between two coordinates via haversine", () => {
    // Bengaluru to Chennai is roughly 290km.
    const distance = estimateHaversineMeters(12.9716, 77.5946, 13.0827, 80.2707);
    expect(distance).toBeGreaterThan(280_000);
    expect(distance).toBeLessThan(300_000);
  });

  it("provides an actionable message per GPS error kind", () => {
    expect(geoErrorMessage("denied")).toMatch(/permission/i);
    expect(geoErrorMessage("timeout")).toMatch(/timed out/i);
    expect(geoErrorMessage("unavailable")).toMatch(/location/i);
    expect(geoErrorMessage("unsupported")).toMatch(/browser/i);
  });
});
