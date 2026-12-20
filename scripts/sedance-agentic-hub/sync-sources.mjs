#!/usr/bin/env node
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstat, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import process from "node:process";

const MAX_FILE_BYTES = 256 * 1024;
const SOURCES = [
  {
    id: "skills-claude-code",
    url: "https://github.com/artubss/SKILLS-CLAUDE-CODE.git",
    branch: "master",
    license: "MIT",
    roots: ["agents/agents", "skills/skills"],
    kindFor: (file) => file.includes("/skills/skills/") ? "skill" : "agent",
  },
  {
    id: "agency-agents",
    url: "https://github.com/msitarzewski/agency-agents.git",
    branch: "main",
    license: "MIT",
    roots: ["academic", "design", "engineering", "finance", "game-development", "gis", "healthcare", "marketing", "paid-media", "product", "project-management", "research", "sales", "security", "spatial-computing", "specialized", "support", "testing"],
    kindFor: () => "agent",
  },
];

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function scalar(value) {
  const text = value.trim();
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) return text.slice(1, -1).trim();
  return text;
}

export function parseAgentMarkdown(markdown, filePath, sourceId, kind) {
  const normalized = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\s*(?:\n|$)/);
  const frontmatter = match ? match[1] : "";
  const body = match ? normalized.slice(match[0].length) : normalized;
  const field = (name) => {
    const found = frontmatter.match(new RegExp("^" + name + ":\\s*(.*)$", "m"));
    return found ? scalar(found[1]) : "";
  };
  const slug = path.basename(filePath, path.extname(filePath)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const heading = (body.match(/^#\s+(.+)$/m) || [])[1];
  const firstParagraph = body.replace(/^#+.*$/gm, "").split(/\n\s*\n/).map((item) => item.trim()).find(Boolean) || "";
  const name = field("name") || (heading || "").trim() || slug;
  const description = field("description") || firstParagraph.slice(0, 500);
  if (!slug || !name || !description) return null;
  return {
    id: sourceId + ":" + kind + ":" + slug,
    source: sourceId,
    kind,
    slug,
    name,
    description,
    sourcePath: filePath.split(path.sep).join("/"),
    contentSha256: createHash("sha256").update(normalized).digest("hex"),
    trust: "untrusted",
    enabled: false,
    reviewRequired: true,
  };
}

async function walkMarkdown(root, current = root, results = []) {
  const entries = await readdir(current, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(current, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) await walkMarkdown(root, full, results);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md") && entry.name.toLowerCase() !== "readme.md") results.push(full);
  }
  return results;
}

async function ensureSource(source, cacheDir, refresh) {
  const destination = path.join(cacheDir, source.id);
  await mkdir(cacheDir, { recursive: true });
  try {
    const stat = await lstat(path.join(destination, ".git"));
    if (!stat.isDirectory()) throw new Error("Refusing non-directory Git metadata at " + destination);
    if (git(["remote", "get-url", "origin"], destination) !== source.url) throw new Error("Source cache remote mismatch for " + source.id);
    if (refresh) {
      git(["fetch", "--depth=1", "origin", source.branch], destination);
      git(["reset", "--hard", "FETCH_HEAD"], destination);
    }
  } catch (error) {
    if (error && error.code !== "ENOENT") throw error;
    git(["clone", "--depth=1", "--filter=blob:none", "--sparse", "--branch", source.branch, source.url, destination], cacheDir);
    git(["sparse-checkout", "set", ...source.roots], destination);
  }
  return { destination, commit: git(["rev-parse", "HEAD"], destination) };
}

async function scanSource(source, destination, commit) {
  const entries = [];
  const rootReal = await realpath(destination);
  for (const root of source.roots) {
    const scanRoot = path.join(destination, root);
    let files;
    try { files = await walkMarkdown(scanRoot); }
    catch (error) { if (error && error.code === "ENOENT") continue; throw error; }
    for (const file of files) {
      const stat = await lstat(file);
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;
      const actual = await realpath(file);
      if (!actual.startsWith(rootReal + path.sep)) continue;
      const relative = path.relative(destination, actual);
      const normalizedPath = "/" + relative.split(path.sep).join("/") + "/";
      const kind = source.kindFor(normalizedPath);
      if (kind === "skill" && path.basename(file).toLowerCase() !== "skill.md") continue;
      const entry = parseAgentMarkdown(await readFile(actual, "utf8"), relative, source.id, kind);
      if (entry) entries.push({ ...entry, sourceCommit: commit, sourceLicense: source.license });
    }
  }
  return entries;
}

function parseArgs(argv) {
  const options = {
    cacheDir: path.join(homedir(), ".openclaw", "agentic-hub", "sources"),
    output: path.join(homedir(), ".openclaw", "agentic-hub", "catalog.json"),
    refresh: false,
    dryRun: false,
  };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--refresh") options.refresh = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--cache-dir" || arg === "--output") {
      const value = argv[++index];
      if (!value || value.startsWith("--")) throw new Error(arg + " requires a path");
      options[arg === "--cache-dir" ? "cacheDir" : "output"] = path.resolve(value);
    } else if (arg === "--help") options.help = true;
    else throw new Error("Unknown argument: " + arg);
  }
  return options;
}

export async function buildCatalog(options) {
  const sources = [];
  const entries = [];
  for (const source of SOURCES) {
    const result = await ensureSource(source, options.cacheDir, options.refresh === true);
    const imported = await scanSource(source, result.destination, result.commit);
    sources.push({ id: source.id, url: source.url, branch: source.branch, commit: result.commit, license: source.license, count: imported.length });
    entries.push(...imported);
  }
  const seen = new Set();
  const catalogEntries = entries.map((entry) => {
    const key = entry.kind + ":" + entry.slug;
    if (!seen.has(key)) { seen.add(key); return entry; }
    return { ...entry, duplicate: true };
  });
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    policy: "quarantine-untrusted-agent-content",
    sources,
    counts: {
      total: catalogEntries.length,
      agents: catalogEntries.filter((entry) => entry.kind === "agent").length,
      skills: catalogEntries.filter((entry) => entry.kind === "skill").length,
      quarantined: catalogEntries.length,
    },
    entries: catalogEntries,
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write("Usage: node scripts/sedance-agentic-hub/sync-sources.mjs [--refresh] [--dry-run] [--cache-dir DIR] [--output FILE]\n");
    return;
  }
  const catalog = await buildCatalog(options);
  const output = JSON.stringify(catalog, null, 2) + "\n";
  if (options.dryRun) process.stdout.write(output);
  else {
    await mkdir(path.dirname(options.output), { recursive: true });
    await writeFile(options.output, output, { mode: 0o600 });
    process.stdout.write("Indexed " + catalog.counts.total + " definitions (" + catalog.counts.agents + " agents, " + catalog.counts.skills + " skills); all remain quarantined.\n" + options.output + "\n");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
    process.exitCode = 1;
  });
}
