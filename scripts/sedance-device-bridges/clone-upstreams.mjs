#!/usr/bin/env node
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOCK_PATH = path.join(HERE, "device-bridges.lock.json");

export function validateBridgeLock(lock) {
  if (!lock || lock.schemaVersion !== 1 || !Array.isArray(lock.bridges) || lock.bridges.length === 0) {
    throw new Error("Unsupported or empty device bridge lockfile.");
  }
  const seen = new Set();
  for (const bridge of lock.bridges) {
    if (!bridge || typeof bridge.id !== "string" || !/^[a-z0-9-]+$/i.test(bridge.id) || seen.has(bridge.id)) {
      throw new Error("Bridge IDs must be unique, non-empty identifiers.");
    }
    seen.add(bridge.id);
    if (typeof bridge.repository !== "string" || !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\.git$/.test(bridge.repository)) {
      throw new Error("Bridge repository must be an HTTPS GitHub .git URL.");
    }
    if (typeof bridge.commit !== "string" || !/^[a-f0-9]{40}$/.test(bridge.commit)) {
      throw new Error("Bridge commit must be a full 40-character lowercase SHA.");
    }
    if (typeof bridge.license !== "string" || !bridge.license.trim()) {
      throw new Error("Bridge license metadata is required.");
    }
  }
  return lock;
}

export function createClonePlan(lock, rootDir) {
  validateBridgeLock(lock);
  return lock.bridges.map((bridge) => ({
    id: bridge.id,
    repository: bridge.repository,
    commit: bridge.commit,
    destination: path.join(rootDir, bridge.id),
  }));
}

function git(args, cwd) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || "git command failed").trim());
  }
  return (result.stdout || "").trim();
}

async function syncOne(item, dryRun) {
  if (dryRun) {
    process.stdout.write("DRY RUN " + JSON.stringify(item) + "\n");
    return;
  }
  await mkdir(path.dirname(item.destination), { recursive: true });
  if (!existsSync(item.destination)) {
    git(["clone", "--filter=blob:none", "--no-checkout", item.repository, item.destination]);
  } else {
    if (!existsSync(path.join(item.destination, ".git"))) {
      throw new Error(item.destination + " exists but is not a Git checkout; refusing to modify it.");
    }
    const origin = git(["remote", "get-url", "origin"], item.destination).replace(/\.git$/, "");
    if (origin !== item.repository.replace(/\.git$/, "")) {
      throw new Error(item.destination + " has a different origin; refusing to overwrite it.");
    }
    if (git(["status", "--porcelain"], item.destination)) {
      throw new Error(item.destination + " has local changes; commit or move them before syncing.");
    }
  }
  git(["fetch", "--depth=1", "origin", item.commit], item.destination);
  git(["checkout", "--detach", item.commit], item.destination);
  process.stdout.write("Pinned " + item.id + " at " + item.commit + "\n");
}

async function main(argv) {
  const unknown = argv.filter((arg) => arg !== "--dry-run");
  if (unknown.length) throw new Error("Unknown arguments: " + unknown.join(" "));
  const dryRun = argv.includes("--dry-run");
  const lock = validateBridgeLock(JSON.parse(await (await import("node:fs/promises")).readFile(LOCK_PATH, "utf8")));
  const rootDir = path.resolve(process.env.SEDANCE_DEVICE_BRIDGES_DIR || path.join(os.homedir(), ".sedance", "device-bridges"));
  const plan = createClonePlan(lock, rootDir);
  for (const item of plan) await syncOne(item, dryRun);
  process.stdout.write((dryRun ? "Planned" : "Synced") + " " + plan.length + " upstream bridge repositories in " + rootDir + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(String(error?.message || error) + "\n");
    process.exitCode = 1;
  });
}
