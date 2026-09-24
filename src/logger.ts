import type { AuditEntry, AuditEvent, AuditFilter, AuditStats, AuditStore, VerifyResult } from "./types.js";
import { buildEntry, verifyChain } from "./hash.js";
import { MemoryStore } from "./stores/memory.js";

/** Options for constructing an {@link AuditLogger}. */
export interface AuditLoggerOptions {
  /** Storage backend. Defaults to an in-memory store. */
  store?: AuditStore;
}

/**
 * Tamper-evident audit logger. Append immutable entries (each sealed into a
 * SHA-256 hash chain), query them with filters, and verify the integrity of
 * the whole log with {@link AuditLogger.verify}.
 *
 * @example
 * ```ts
 * const logger = new AuditLogger();
 * const log = await logger.append({ actor: "alice", action: "login", metadata: { ok: true } });
 * const report = await logger.verify();
 * // report.valid === true
 * ```
 */
export class AuditLogger {
  private readonly store: AuditStore;

  constructor(options: AuditLoggerOptions = {}) {
    this.store = options.store ?? new MemoryStore();
  }

  /** Append an event to the log; returns the sealed entry. */
  async append(event: AuditEvent): Promise<AuditEntry> {
    const last = await this.store.last();
    const timestamp = event.timestamp ?? new Date().toISOString();
    const entry = buildEntry(
      (last?.seq ?? 0) + 1,
      timestamp,
      event.actor,
      event.action,
      { resource: event.resource, metadata: event.metadata },
      last?.hash ?? "",
    );
    await this.store.append(entry);
    return entry;
  }

  /** Return all entries that match (all of) the given filters. */
  async query(filter: AuditFilter = {}): Promise<AuditEntry[]> {
    const entries = await this.store.all();
    let result = entries;

    if (filter.actor !== undefined) {
      result = result.filter((e) => e.actor === filter.actor);
    }
    if (filter.action !== undefined) {
      result = result.filter((e) => e.action === filter.action);
    }
    if (filter.resource !== undefined) {
      result = result.filter((e) => e.resource === filter.resource);
    }
    if (filter.from !== undefined) {
      result = result.filter((e) => e.timestamp >= filter.from!);
    }
    if (filter.to !== undefined) {
      result = result.filter((e) => e.timestamp <= filter.to!);
    }
    if (filter.limit !== undefined && filter.limit >= 0) {
      result = result.slice(0, filter.limit);
    }
    return result;
  }

  /** Return the most recent `n` entries (up to all of them). */
  async tail(n: number): Promise<AuditEntry[]> {
    const entries = await this.store.all();
    return entries.slice(-Math.max(0, n));
  }

  /** Verify the integrity of the entire log (hash chain sound). */
  async verify(): Promise<VerifyResult> {
    const entries = await this.store.all();
    return verifyChain(entries);
  }

  /** Aggregate statistics about the log. */
  async stats(): Promise<AuditStats> {
    const entries = await this.store.all();
    const actors = new Set<string>();
    const actions = new Set<string>();
    for (const e of entries) {
      actors.add(e.actor);
      actions.add(e.action);
    }
    return {
      count: entries.length,
      firstSeq: entries.length > 0 ? entries[0]!.seq : null,
      lastSeq: entries.length > 0 ? entries[entries.length - 1]!.seq : null,
      firstTimestamp: entries.length > 0 ? entries[0]!.timestamp : null,
      lastTimestamp: entries.length > 0 ? entries[entries.length - 1]!.timestamp : null,
      actors: actors.size,
      actions: actions.size,
    };
  }
}
