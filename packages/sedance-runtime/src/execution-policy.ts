import type { ExecutionSpec } from "./contracts.js";

const SECRET_NAME = /(api[_-]?key|token|secret|password|credential|private[_-]?key)/iu;
const BLOCKED_TARGET_PREFIXES = ["/etc", "/proc", "/sys", "/dev", "/root", "/home", "/run", "/var/run", "/var/lib/docker", "/var/lib/containerd", "/var/lib/kubelet"];

function normalizedAbsolutePath(value: string): string {
  const segments = value.split("/");
  if (
    !value.startsWith("/") ||
    value.includes("\\") ||
    segments.some((segment) => segment === "." || segment === "..")
  ) {
    throw new Error("Mount targets must be normalized absolute container paths");
  }
  const normalized = value.replace(/\\/{2,}/gu, "/").replace(/\\/$/u, "") || "/";
  if (
    normalized === "/" ||
    BLOCKED_TARGET_PREFIXES.some((blocked) =>
      normalized === blocked || normalized.startsWith(`${blocked}/`),
    )
  ) {
    throw new Error(`Mount target is not allowed: ${normalized}`);
  }
  return normalized;
}

export function validateExecutionSpec(spec: ExecutionSpec): void {
  if (!spec || typeof spec !== "object") throw new Error("Execution spec must be an object");
  if (
    typeof spec.runId !== "string" || typeof spec.ownerId !== "string" || typeof spec.agentId !== "string" ||
    !spec.runId.trim() || !spec.ownerId.trim() || !spec.agentId.trim()
  ) {
    throw new Error("Execution identity fields are required");
  }
  if (typeof spec.command !== "string" || !spec.command.trim() || spec.command.length > 32_000 || spec.command.includes("\0")) {
    throw new Error("Execution command must be non-empty, at most 32000 characters and contain no NUL bytes");
  }
  if (spec.workdir !== undefined) {
    if (!spec.workdir.trim() || spec.workdir.length > 2048 || spec.workdir.includes("\0")) {
      throw new Error("Execution workdir is invalid");
    }
    const normalizedWorkdir = normalizedAbsolutePath(spec.workdir);
    if (normalizedWorkdir !== spec.workdir.replace(/\/$/u, "")) {
      throw new Error("Execution workdir must be a normalized absolute container path");
    }
  }
  if (
    !/^[a-z0-9][a-z0-9._/:@-]{0,250}$/iu.test(spec.image) ||
    !/@sha256:[a-f0-9]{64}$/iu.test(spec.image)
  ) {
    throw new Error("Execution image must be pinned by an immutable sha256 digest");
  }
  if (!spec.limits || typeof spec.limits !== "object") throw new Error("Execution limits are required");
  const { timeoutMs, memoryMb, cpuShares, pids } = spec.limits;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 30 * 60_000) {
    throw new Error("Execution timeout must be between 1 second and 30 minutes");
  }
  if (!Number.isSafeInteger(memoryMb) || memoryMb < 128 || memoryMb > 16_384) {
    throw new Error("Execution memory limit is outside the permitted range");
  }
  if (!Number.isSafeInteger(cpuShares) || cpuShares < 2 || cpuShares > 4096) {
    throw new Error("Execution CPU shares are outside the permitted range");
  }
  if (!Number.isSafeInteger(pids) || pids < 16 || pids > 1024) {
    throw new Error("Execution PID limit is outside the permitted range");
  }

  if (!Array.isArray(spec.mounts)) throw new Error("Execution mounts must be an array");
  const targets = new Set<string>();
  for (const mount of spec.mounts) {
    if (!mount || typeof mount !== "object" || typeof mount.sourceRef !== "string" || typeof mount.target !== "string" || typeof mount.readOnly !== "boolean") {
      throw new Error("Execution mount is invalid");
    }
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,200}$/u.test(mount.sourceRef)) throw new Error("Mount sourceRef must be an opaque identifier");
    const target = normalizedAbsolutePath(mount.target);
    if (targets.has(target)) throw new Error(`Duplicate mount target: ${target}`);
    targets.add(target);
  }

  if (!spec.environment || typeof spec.environment !== "object" || Array.isArray(spec.environment)) {
    throw new Error("Execution environment must be a key-value object");
  }
  for (const [name, value] of Object.entries(spec.environment)) {
    if (typeof value !== "string") throw new Error(`Environment variable must be a string: ${name}`);
    if (!/^[A-Z_][A-Z0-9_]*$/u.test(name) || SECRET_NAME.test(name)) {
      throw new Error(`Environment variable is not permitted: ${name}`);
    }
    if (value.includes("\0")) throw new Error(`Environment variable contains a null byte: ${name}`);
  }

  if (!Array.isArray(spec.credentialRefs)) throw new Error("Credential references must be an array");
  for (const ref of spec.credentialRefs) {
    if (typeof ref !== "string") throw new Error("Credential references must be opaque strings");
    if (!/^(provider|vault|secretref|credential):[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,190}$/u.test(ref)) {
      throw new Error("Credential references must be opaque identifiers, not secret values");
    }
  }

  if (!spec.network || typeof spec.network !== "object") {
    throw new Error("Execution network policy is invalid");
  }
  const network = spec.network as { mode: unknown; hosts?: unknown };
  if (network.mode === "none") {
    if (network.hosts !== undefined && (!Array.isArray(network.hosts) || network.hosts.length > 0)) {
      throw new Error("Network mode none cannot include allowlist hosts");
    }
    return;
  }
  if (network.mode !== "allowlist" || !Array.isArray(network.hosts)) {
    throw new Error("Execution network mode must be none or allowlist");
  }
  if (network.hosts.length === 0) throw new Error("Network allowlist cannot be empty");
  for (const host of network.hosts) {
    if (typeof host !== "string" || !/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/iu.test(host) || host.includes("..")) {
      throw new Error("Invalid network allowlist host: " + String(host));
    }
    const normalizedHost = host.toLowerCase();
    if (!normalizedHost.includes(".")) {
      throw new Error("Network allowlist host must be a fully qualified hostname: " + host);
    }
    const isIpv4Literal = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/u.test(normalizedHost);
    const isLocalHost = normalizedHost === "localhost" ||
      normalizedHost.endsWith(".localhost") ||
      normalizedHost.endsWith(".local") ||
      normalizedHost.endsWith(".internal") ||
      normalizedHost === "metadata.google.internal";
    if (isIpv4Literal || isLocalHost) {
      throw new Error("Network allowlist host is local or an IP literal: " + host);
    }
  }
}
