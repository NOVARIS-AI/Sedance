import type { SkillProposal, SkillStore, SkillTestResult, SkillProposalState } from "./contracts.js";

function required(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} is required`);
  return normalized;
}

export class SkillGovernance {
  constructor(
    private readonly store: SkillStore,
    private readonly now: () => number = Date.now,
    private readonly id: () => string = () => crypto.randomUUID(),
  ) {}

  async propose(input: {
    ownerId: string;
    name: string;
    description: string;
    sourceRunId: string;
    permissions: string[];
    contentDigest: string;
  }): Promise<SkillProposal> {
    const at = this.now();
    const proposal: SkillProposal = {
      id: this.id(),
      ownerId: required(input.ownerId, "ownerId"),
      name: required(input.name, "name"),
      description: required(input.description, "description"),
      sourceRunId: required(input.sourceRunId, "sourceRunId"),
      version: 0,
      state: "proposed",
      permissions: [...new Set(input.permissions.map((permission) => required(permission, "permission")))].sort(),
      contentDigest: required(input.contentDigest, "contentDigest"),
      createdAt: at,
      updatedAt: at,
    };
    await this.store.create(proposal);
    return proposal;
  }

  async submitForReview(id: string): Promise<SkillProposal> {
    return this.move(id, ["proposed"], { state: "in_review", updatedAt: this.now() });
  }

  async recordTests(id: string, reviewerId: string, tests: SkillTestResult): Promise<SkillProposal> {
    if (!tests.suite.trim() || !tests.summary.trim()) throw new Error("Test suite and summary are required");
    if (!Number.isFinite(tests.completedAt) || tests.completedAt > this.now()) {
      throw new Error("Test completion time is invalid");
    }
    return this.move(id, ["in_review"], {
      state: tests.passed ? "tested" : "rejected",
      tests,
      reviewerId: required(reviewerId, "reviewerId"),
      reviewNote: tests.summary,
      updatedAt: this.now(),
    });
  }

  async approve(id: string, reviewerId: string, note: string): Promise<SkillProposal> {
    const current = await this.require(id);
    if (!current.tests?.passed) throw new Error("A passing test record is required before approval");
    return this.move(id, ["tested"], {
      state: "approved",
      reviewerId: required(reviewerId, "reviewerId"),
      reviewNote: required(note, "note"),
      updatedAt: this.now(),
    });
  }

  async activate(id: string): Promise<SkillProposal> {
    const current = await this.require(id);
    if (current.state !== "approved" || !current.tests?.passed) {
      throw new Error("Only an approved skill with passing tests can be activated");
    }
    return this.move(id, ["approved"], { state: "active", updatedAt: this.now() });
  }

  async reject(id: string, reviewerId: string, note: string): Promise<SkillProposal> {
    return this.move(id, ["proposed", "in_review", "tested"], {
      state: "rejected",
      reviewerId: required(reviewerId, "reviewerId"),
      reviewNote: required(note, "note"),
      updatedAt: this.now(),
    });
  }

  async revoke(id: string, reviewerId: string, note: string): Promise<SkillProposal> {
    return this.move(id, ["active", "approved"], {
      state: "revoked",
      reviewerId: required(reviewerId, "reviewerId"),
      reviewNote: required(note, "note"),
      updatedAt: this.now(),
    });
  }

  private async require(id: string): Promise<SkillProposal> {
    const proposal = await this.store.get(required(id, "id"));
    if (!proposal) throw new Error("Skill proposal not found");
    return proposal;
  }

  private async move(
    id: string,
    expected: readonly SkillProposalState[],
    patch: Partial<Omit<SkillProposal, "id" | "ownerId" | "createdAt">>,
  ): Promise<SkillProposal> {
    const current = await this.require(id);
    const updated = await this.store.transition(id, current.version, expected, {
      ...patch,
      version: current.version + 1,
    });
    if (!updated) throw new Error("Skill proposal changed concurrently; reload before retrying");
    return updated;
  }
}
