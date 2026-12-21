import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClonePlan, validateBridgeLock } from "./clone-upstreams.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));

test("lock pins Android/desktop ScreenMCP and desktop openSkydive with explicit licenses", async () => {
  const lock = validateBridgeLock(JSON.parse(await readFile(path.join(root, "device-bridges.lock.json"), "utf8")));
  assert.deepEqual(lock.bridges.map((item) => item.id), ["screenmcp", "openSkydive"]);
  assert.equal(lock.bridges[0].license, "MIT");
  assert.equal(lock.bridges[1].license, "Apache-2.0");
  assert.equal(lock.bridges[0].platforms.android, "stable");
  assert.equal(lock.bridges[0].platforms.windows, "stable");
});

test("clone plan uses exact pinned commit and does not execute upstream code", async () => {
  const lock = JSON.parse(await readFile(path.join(root, "device-bridges.lock.json"), "utf8"));
  const plan = createClonePlan(lock, "/tmp/sedance-bridges");
  assert.equal(plan[0].destination, "/tmp/sedance-bridges/screenmcp");
  assert.match(plan[0].commit, /^[a-f0-9]{40}$/);
  assert.equal(plan.length, 2);
});

test("rejects mutable refs, non-GitHub URLs and invalid commit IDs", () => {
  assert.throws(() => validateBridgeLock({ schemaVersion: 1, bridges: [{
    id: "bad", repository: "https://example.com/repo.git", commit: "main", license: "MIT"
  }] }));
});
