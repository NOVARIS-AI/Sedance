import test from "node:test";
import assert from "node:assert/strict";
import { aggregateAgenticHubResults } from "./native-result-aggregation.mjs";

const plan = {
  schemaVersion: 1,
  planId: "multi-specialist",
  tasks: [
    { id: "research", agentName: "Researcher", runtimeAgentId: "researcher" },
    { id: "review", agentName: "Reviewer", runtimeAgentId: "reviewer" },
  ],
};
const execution = {
  status: "succeeded",
  results: [
    { taskId: "review", status: "succeeded", receipt: { runId: "run-2" }, completion: { result: "Cross-check: source A agrees." } },
    { taskId: "research", status: "succeeded", receipt: { runId: "run-1" }, completion: { result: "Finding: source A supports the claim." } },
  ],
};

test("aggregates all verified results in plan order with provenance", () => {
  const output = aggregateAgenticHubResults(plan, execution);
  assert.equal(output.status, "verified");
  assert.equal(output.specialistCount, 2);
  assert.match(output.combinedResult, /Researcher — research/);
  assert.match(output.combinedResult, /Reviewer — review/);
  assert.ok(output.combinedResult.indexOf("Researcher") < output.combinedResult.indexOf("Reviewer"));
  assert.equal(output.specialists[1].runId, "run-2");
  assert.equal(output.synthesisPolicy, "source-preserving-no-invented-consensus");
});

test("refuses partial, failed, duplicate or missing worker results", () => {
  assert.throws(() => aggregateAgenticHubResults(plan, { ...execution, status: "failed" }), /fully successful/);
  assert.throws(() => aggregateAgenticHubResults(plan, { ...execution, results: [execution.results[0]] }), /Every planned task/);
  assert.throws(() => aggregateAgenticHubResults(plan, { ...execution, results: [execution.results[0], execution.results[0]] }), /duplicate task id/);
  assert.throws(() => aggregateAgenticHubResults(plan, { ...execution, results: execution.results.map((item) => ({ ...item, status: "failed" })) }), /Unverified/);
});

test("bounds individual and combined worker output", () => {
  assert.throws(() => aggregateAgenticHubResults(plan, { ...execution, results: execution.results.map((item) => ({ ...item, completion: { result: "x".repeat(12001) } })) }), /exceeds 12000/);
});
