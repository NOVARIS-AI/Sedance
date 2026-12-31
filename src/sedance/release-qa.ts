export const SEDANCE_RELEASE_GATES = [
  "typecheck",
  "lint",
  "unit-integration-tests",
  "dependency-secret-scan",
  "permission-review",
  "accessibility",
  "low-memory-performance",
  "network-recovery",
  "stale-target-handling",
  "android-device-smoke",
  "desktop-host-smoke",
] as const;

export type SedanceReleaseGate = typeof SEDANCE_RELEASE_GATES[number];
export type ReleaseGateResult = "passed" | "failed" | "not-run";

export type ReleaseQaReport = {
  ready: boolean;
  passed: SedanceReleaseGate[];
  failed: SedanceReleaseGate[];
  notRun: SedanceReleaseGate[];
};

/** Release is blocked unless every required gate has an explicit passing result. */
export function evaluateSedanceReleaseQa(
  results: Partial<Record<SedanceReleaseGate, ReleaseGateResult>>,
): ReleaseQaReport {
  const passed: SedanceReleaseGate[] = [];
  const failed: SedanceReleaseGate[] = [];
  const notRun: SedanceReleaseGate[] = [];

  for (const gate of SEDANCE_RELEASE_GATES) {
    const result = results[gate] ?? "not-run";
    if (result === "passed") passed.push(gate);
    else if (result === "failed") failed.push(gate);
    else notRun.push(gate);
  }

  return {
    ready: failed.length === 0 && notRun.length === 0,
    passed,
    failed,
    notRun,
  };
}
