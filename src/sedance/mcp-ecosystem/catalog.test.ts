import { describe, expect, it } from "vitest";

import {
  getSedanceIntegration,
  getSedanceIntegrationCatalogSummary,
  listSedanceIntegrations,
  SEDANCE_INTEGRATION_CATALOG,
} from "./catalog.js";

describe("SEDANCE integration catalogue", () => {
  it("contains unique stable integration identifiers", () => {
    const ids = SEDANCE_INTEGRATION_CATALOG.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("marks the existing Gateway MCP runtime for reuse instead of replacement", () => {
    expect(getSedanceIntegration("openclaw-mcp-runtime")).toMatchObject({
      status: "core-existing",
      adoption: "reuse-core",
      kind: "native-adapter",
    });
  });

  it("filters integrations by category, status, kind and platform", () => {
    expect(listSedanceIntegrations({ category: "mobile" }).every((entry) => entry.category === "mobile")).toBe(true);
    expect(listSedanceIntegrations({ status: "candidate" }).every((entry) => entry.status === "candidate")).toBe(true);
    expect(listSedanceIntegrations({ kind: "mcp-server" }).every((entry) => entry.kind === "mcp-server")).toBe(true);
    expect(listSedanceIntegrations({ platform: "ANDROID" }).map((entry) => entry.id)).toContain("appium-mcp");
  });

  it("returns undefined for unknown integration identifiers", () => {
    expect(getSedanceIntegration("not-a-real-integration")).toBeUndefined();
  });

  it("reports a summary consistent with the catalogue", () => {
    const summary = getSedanceIntegrationCatalogSummary();
    expect(summary.total).toBe(SEDANCE_INTEGRATION_CATALOG.length);
    expect(summary.coreExisting + summary.candidates + summary.planned).toBe(summary.total);
  });
});
