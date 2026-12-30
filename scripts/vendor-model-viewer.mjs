import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const outputDir = path.join(root, "ui", "public", "vendor");
const files = [
  {
    url: "https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js",
    name: "model-viewer-4.0.0.min.js",
    maxBytes: 2 * 1024 * 1024,
  },
  {
    url: "https://raw.githubusercontent.com/google/model-viewer/v4.0.0/LICENSE",
    name: "MODEL-VIEWER-APACHE-2.0-LICENSE.txt",
    maxBytes: 32 * 1024,
  },
];

await mkdir(outputDir, { recursive: true });
const manifest = {};
for (const file of files) {
  const target = path.join(outputDir, file.name);
  let bytes;
  try {
    const existing = await readFile(target);
    if (existing.length > 0 && existing.length <= file.maxBytes) bytes = existing;
  } catch {}
  if (!bytes) {
    const response = await fetch(file.url, { redirect: "error" });
    if (!response.ok) throw new Error(`Could not vendor ${file.name}: HTTP ${response.status}`);
    const data = new Uint8Array(await response.arrayBuffer());
    if (!data.byteLength || data.byteLength > file.maxBytes) {
      throw new Error(`Unexpected size for ${file.name}: ${data.byteLength} bytes`);
    }
    bytes = Buffer.from(data);
    await writeFile(target, bytes);
  }
  if (file.name.endsWith("LICENSE.txt") && !bytes.toString("utf8").includes("Apache License")) {
    throw new Error("The model-viewer license file did not contain the Apache 2.0 license text.");
  }
  manifest[file.name] = {
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.byteLength,
    source: file.url,
  };
}
await writeFile(
  path.join(outputDir, "model-viewer-4.0.0.manifest.json"),
  JSON.stringify(manifest, null, 2) + "\n",
);
console.log("Vendored model-viewer 4.0.0 for offline Whiteboard previews.");
