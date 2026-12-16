import { describe, expect, it } from "vitest";
import type { SkillProposal, SkillStore, SkillProposalState } from "../../packages/sedance-runtime/src/contracts.js";
import { SkillGovernance } from "../../packages/sedance-runtime/src/skill-governance.js";

class MemorySkillStore implements SkillStore {
  private readonly proposals = new Map<string, SkillProposal>();
  async create(proposal: SkillProposal) { this.proposals.set(proposal.id, proposal); }
  async get(id: string) { return this.proposals.get(id); }
  async transition(
    id: string,
    version: number,
    expected: readonly SkillProposalState[],
    patch: Partial<Omit<SkillProposal, "id" | "ownerId" | "createdAt">>,
  ) {
    const current = this.proposals.get(id);
    if (!current || current.version !== version || !expected.includes(current.state)) return undefined;
    const updated = { ...current, ...patch };
    this.proposals.set(id, updated);
    return updated;
  }
}

describe("SEDANCE skill governance", () => {
  it("prevents activation until review and passing tests are recorded", async () => {
    const governance = new SkillGovernance(new MemorySkillStore(), () => 100, () => "skill-1");
    const proposal = await governance.propose({
      ownerId: "owner-a",
      name: "research-summary",
      description: "Summarize approved research results",
      sourceRunId: "run-1",
      permissions: ["web.search"],
      contentDigest: "sha256:abc123",
    });
    await expect(governance.activate(proposal.id)).rejects.toThrow("Only an approved skill");
    await governance.submitForReview(proposal.id);
    await governance.recordTests(proposal.id, "reviewer-a", {
      passed: true, suite: "skill-contract", summary: "All checks passed", completedAt: 100,
    });
    await governance.approve(proposal.id, "reviewer-a", "Reviewed permissions and tests");
    expect((await governance.activate(proposal.id)).state).toBe("active");
  });

  it("rejects failed test results", async () => {
    const governance = new SkillGovernance(new MemorySkillStore(), () => 100, () => "skill-2");
    const proposal = await governance.propose({
      ownerId: "owner-a", name: "unsafe-skill", description: "Test", sourceRunId: "run-2",
      permissions: ["shell.exec"], contentDigest: "sha256:def456",
    });
    await governance.submitForReview(proposal.id);
    const rejected = await governance.recordTests(proposal.id, "reviewer-a", {
      passed: false, suite: "security", summary: "Permission boundary failed", completedAt: 100,
    });
    expect(rejected.state).toBe("rejected");
    await expect(governance.approve(proposal.id, "reviewer-a", "No")).rejects.toThrow("Passing test");
  });
});
