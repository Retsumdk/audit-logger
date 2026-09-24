import { createHash } from "node:crypto";
import type { AuditEntry, AuditEvent, VerifyResult } from "./types.js";

/** Deterministic, order-stable canonical serialization of an entry's fields. */
export function canonicalize(input: {
  seq: number;
  timestamp: string;
  actor: string;
  action: string;
  resource?: string;
  metadata?: Record<string, unknown>;
  prevHash: string;
}): string {
  // Reflect.entries preserves object property insertion order, which is
  // deterministic as long as metadata is built consistently.
  const sortedMeta: Record<string, unknown> = {};
  for (const key of Object.keys(input.metadata ?? {}).sort()) {
    sortedMeta[key] = (input.metadata as Record<string, unknown>)[key];
  }
  const meta = Object.entries(sortedMeta).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join("|");
  return [
    String(input.seq),
    input.timestamp,
    input.actor,
    input.action,
    input.resource ?? "",
    meta,
    input.prevHash,
  ].join("\u0000");
}

/** Compute the SHA-256 (hex) hash that seals the given plain fields. */
export function hashEntry(input: {
  seq: number;
  timestamp: string;
  actor: string;
  action: string;
  resource?: string;
  metadata?: Record<string, unknown>;
  prevHash: string;
}): string {
  return createHash("sha256").update(canonicalize(input)).digest("hex");
}

/** Build a sealed entry from plain fields, computing its hash chain link. */
export function buildEntry(
  seq: number,
  timestamp: string,
  actor: string,
  action: string,
  extra: { resource?: string; metadata?: Record<string, unknown> } = {},
  prevHash = "",
): AuditEntry {
  return {
    seq,
    timestamp,
    actor,
    action,
    resource: extra.resource,
    metadata: extra.metadata,
    prevHash,
    hash: hashEntry({ seq, timestamp, actor, action, ...extra, prevHash }),
  };
}

/**
 * Verify that a full log forms a sound hash chain: every entry recomputes to
 * its own stored hash AND links to the previous entry's hash (prevHash of
 * entry N+1 === hash of entry N).
 */
export function verifyChain(entries: AuditEntry[]): VerifyResult {
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]!;
    const expectedHash = hashEntry({
      seq: e.seq,
      timestamp: e.timestamp,
      actor: e.actor,
      action: e.action,
      resource: e.resource,
      metadata: e.metadata,
      prevHash: e.prevHash,
    });

    if (i === 0 && e.prevHash !== "") {
      return { valid: false, verifiedUpTo: 0, firstBadIndex: 0, reason: "first entry must have an empty prevHash" };
    }
    if (i > 0 && e.prevHash !== entries[i - 1]!.hash) {
      return { valid: false, verifiedUpTo: i, firstBadIndex: i, reason: `entry ${i} prevHash does not link to entry ${i - 1} hash` };
    }
    if (e.hash !== expectedHash) {
      return { valid: false, verifiedUpTo: i, firstBadIndex: i, reason: `entry ${i} hash is inconsistent with its contents` };
    }
  }
  return { valid: true, verifiedUpTo: entries.length, firstBadIndex: null, reason: "log is intact" };
}

export type { AuditEvent };
