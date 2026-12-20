import { readFile, rename, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const HASH = /^[a-f0-9]{64}$/;
const ID = /^[a-z0-9-]+:(agent|skill):[a-z0-9-]+$/;

export function searchCatalog(catalog, query, options = {}) {
  if (!catalog || catalog.schemaVersion !== 1 || !Array.isArray(catalog.entries)) {
    throw new TypeError("Unsupported agentic-hub catalog");
  }
  const terms = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const kind = options.kind;
  const source = options.source;
  return catalog.entries.filter((entry) => {
    if (kind && entry.kind !== kind) return false;
    if (source && entry.source !== source) return false;
    const haystack = [entry.id, entry.name, entry.description, entry.slug, entry.sourcePath].join(" ").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  }).map((entry) => ({ ...entry }));
}

export function setCatalogApproval(state, entry, decision) {
  if (!entry || !ID.test(entry.id ?? "") || !HASH.test(entry.contentSha256 ?? "")) {
    throw new TypeError("Entry identity or content hash is invalid");
  }
  if (entry.trust !== "untrusted" || entry.reviewRequired !== true) {
    throw new Error("Only quarantined untrusted entries can be reviewed here");
  }
  if (decision.action !== "approve" && decision.action !== "disable") {
    throw new TypeError("Decision must be approve or disable");
  }
  const reviewer = String(decision.reviewer ?? "").trim();
  if (!reviewer || reviewer.length > 120) throw new TypeError("A reviewer identity is required");
  const reason = String(decision.reason ?? "").trim();
  if (reason.length > 1000) throw new RangeError("Review reason is too long");
  const prior = state?.approvals && typeof state.approvals === "object" ? state.approvals : {};
  const approved = decision.action === "approve";
  return {
    schemaVersion: 1,
    updatedAt: new Date(decision.at ?? Date.now()).toISOString(),
    approvals: {
      ...prior,
      [entry.id]: {
        contentSha256: entry.contentSha256,
        enabled: approved,
        reviewer,
        reason,
        reviewedAt: new Date(decision.at ?? Date.now()).toISOString(),
      },
    },
  };
}

export function isEntryApproved(entry, state) {
  const approval = state?.approvals?.[entry?.id];
  return Boolean(entry && approval?.enabled === true &&
    approval.contentSha256 === entry.contentSha256 &&
    HASH.test(entry.contentSha256 ?? ""));
}

export async function readGovernance(file) {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8"));
    if (parsed.schemaVersion !== 1 || !parsed.approvals || typeof parsed.approvals !== "object") {
      throw new TypeError("Invalid governance state");
    }
    return parsed;
  } catch (error) {
    if (error?.code === "ENOENT") return { schemaVersion: 1, approvals: {} };
    throw error;
  }
}

export async function writeGovernanceAtomic(file, state) {
  const destination = path.resolve(file);
  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = destination + "." + process.pid + ".tmp";
  await writeFile(temporary, JSON.stringify(state, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  await rename(temporary, destination);
}
