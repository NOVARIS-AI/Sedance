import test from "node:test";
import assert from "node:assert/strict";
import { parseAgentMarkdown } from "./sync-sources.mjs";

test("parses specialist metadata and quarantines imported content", () => {
  const entry = parseAgentMarkdown("---\nname: AI Engineer\ndescription: Builds AI systems.\n---\n\n# Mission\n\nDo useful work.\n", "engineering/ai-engineer.md", "agency-agents", "agent");
  assert.equal(entry.name, "AI Engineer");
  assert.equal(entry.description, "Builds AI systems.");
  assert.equal(entry.id, "agency-agents:agent:ai-engineer");
  assert.equal(entry.enabled, false);
  assert.equal(entry.trust, "untrusted");
  assert.equal(entry.reviewRequired, true);
  assert.match(entry.contentSha256, /^[a-f0-9]{64}$/);
});

test("falls back to a heading and rejects empty definitions", () => {
  const entry = parseAgentMarkdown("# Research Specialist\n\nFind reliable sources and summarize them.\n", "research.md", "agency-agents", "agent");
  assert.equal(entry.name, "Research Specialist");
  assert.equal(entry.description, "Find reliable sources and summarize them.");
  assert.equal(parseAgentMarkdown("   ", "empty.md", "agency-agents", "agent"), null);
});

test("normalizes Windows line endings and a UTF-8 BOM", () => {
  const entry = parseAgentMarkdown("\uFEFF---\r\nname: Writer\r\ndescription: Writes clearly.\r\n---\r\n\r\n# Work\r\n", "writer.md", "agency-agents", "agent");
  assert.equal(entry.name, "Writer");
  assert.equal(entry.description, "Writes clearly.");
});
