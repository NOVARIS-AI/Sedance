import { describe, expect, it } from "vitest";
import { evaluateSedanceReleaseQa, SEDANCE_RELEASE_GATES } from "./release-qa.js";

describe("Sedance release QA", () => {
  it("blocks release when required checks have not run", () => {
    const report = evaluateSedanceReleaseQa({ typecheck: "passed" });
    expect(report.ready).toBe(false);
    expect(report.notRun).toContain("android-device-smoke");
    expect(report.notRun).toContain("desktop-host-smoke");
  });

  it("blocks release on any failed gate", () => {
    const results = Object.fromEntries(SEDANCE_RELEASE_GATES.map((gate) => [gate, "passed"]));
    results["permission-review"] = "failed";
    const report = evaluateSedanceReleaseQa(results);
    expect(report.ready).toBe(false);
    expect(report.failed).toEqual(["permission-review"]);
  });

  it("allows release only when every gate explicitly passes", () => {
    const results = Object.fromEntries(SEDANCE_RELEASE_GATES.map((gate) => [gate, "passed"]));
    expect(evaluateSedanceReleaseQa(results).ready).toBe(true);
  });
});
