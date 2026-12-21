#!/usr/bin/env node
import { homedir } from "node:os";
import path from "node:path";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { searchCatalog, setCatalogApproval, readGovernance, writeGovernanceAtomic, isEntryApproved } from "./catalog-governance.mjs";

const dir = path.resolve(process.env.SEDANCE_AGENTIC_HUB_DIR ?? path.join(homedir(), ".openclaw", "agentic-hub"));
const catalogFile = path.join(dir, "catalog.json");
const governanceFile = path.join(dir, "governance.json");
const mappingsFile = path.join(dir, "agent-mappings.json");

async function readCatalog() {
  const value = JSON.parse(await readFile(catalogFile, "utf8"));
  if (value.schemaVersion !== 1 || !Array.isArray(value.entries)) throw new Error("Unsupported catalog schema");
  return value;
}
async function writeJsonAtomic(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = file + "." + process.pid + ".tmp";
  await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  await rename(temporary, file);
}
function usage() {
  console.log(`SEDANCE Agentic Hub administration
  node scripts/sedance-agentic-hub/admin.mjs search <terms...>
  node scripts/sedance-agentic-hub/admin.mjs approve <entry-id> --reviewer <id> [--reason <text>]
  node scripts/sedance-agentic-hub/admin.mjs disable <entry-id> --reviewer <id> [--reason <text>]
  node scripts/sedance-agentic-hub/admin.mjs map <entry-id> <native-agent-id>
  node scripts/sedance-agentic-hub/admin.mjs unmap <entry-id>
  node scripts/sedance-agentic-hub/admin.mjs status

Data directory: ${dir}`);
}
function option(args, name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}
const [command, ...args] = process.argv.slice(2);
if (!command || command === "help" || command === "--help") {
  usage();
  process.exit(0);
}
const catalog = await readCatalog();
const governance = await readGovernance(governanceFile);
const mappings = await readFile(mappingsFile, "utf8").then((value) => JSON.parse(value)).catch((error) => {
  if (error?.code === "ENOENT") return {};
  throw error;
});
if (command === "search") {
  const results = searchCatalog(catalog, args.join(" "));
  console.log(JSON.stringify(results.map((entry) => ({
    id: entry.id, kind: entry.kind, name: entry.name, source: entry.source,
    approved: isEntryApproved(entry, governance),
    mapped: mappings[entry.id]?.enabled === true,
    contentSha256: entry.contentSha256,
  })), null, 2));
} else if (command === "approve" || command === "disable") {
  const entry = catalog.entries.find((item) => item.id === args[0]);
  if (!entry) throw new Error("Catalog entry not found: " + args[0]);
  const reviewer = option(args, "--reviewer");
  const reason = option(args, "--reason") ?? "";
  if (!reviewer) throw new Error("--reviewer is required");
  const next = setCatalogApproval(governance, entry, {
    action: command, reviewer, reason,
  });
  await writeGovernanceAtomic(governanceFile, next);
  if (command === "disable" && mappings[entry.id]) {
    mappings[entry.id] = { ...mappings[entry.id], enabled: false };
    await writeJsonAtomic(mappingsFile, mappings);
  }
  console.log(JSON.stringify({ entryId: entry.id, action: command, contentSha256: entry.contentSha256 }));
} else if (command === "map") {
  const entry = catalog.entries.find((item) => item.id === args[0]);
  const runtimeAgentId = args[1] ?? "";
  if (!entry || entry.kind !== "agent") throw new Error("A catalog agent entry is required");
  if (!isEntryApproved(entry, governance)) throw new Error("Approve this exact catalog hash before mapping it");
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(runtimeAgentId)) throw new Error("Invalid native agent id");
  mappings[entry.id] = { runtimeAgentId, enabled: true };
  await writeJsonAtomic(mappingsFile, mappings);
  console.log(JSON.stringify({ entryId: entry.id, runtimeAgentId, enabled: true }));
} else if (command === "unmap") {
  const entryId = args[0];
  if (!entryId || !mappings[entryId]) throw new Error("Agent mapping not found");
  mappings[entryId] = { ...mappings[entryId], enabled: false };
  await writeJsonAtomic(mappingsFile, mappings);
  console.log(JSON.stringify({ entryId, enabled: false }));
} else if (command === "status") {
  console.log(JSON.stringify({
    catalogEntries: catalog.entries.length,
    approvedEntries: catalog.entries.filter((entry) => isEntryApproved(entry, governance)).length,
    enabledMappings: Object.values(mappings).filter((entry) => entry?.enabled === true).length,
    dataDir: dir,
  }, null, 2));
} else {
  usage();
  process.exitCode = 2;
}
