/** A single immutable, tamper-evident audit record. */
export interface AuditEntry {
  /** Monotonically increasing sequence number (1-based across the whole log). */
  seq: number;
  /** ISO-8601 timestamp of when the event occurred. */
  timestamp: string;
  /** Who caused the event (user id, service name, API key id, …). */
  actor: string;
  /** What happened (e.g. "user.login", "config.update", "order.refund"). */
  action: string;
  /** The thing the action was performed on, when relevant. */
  resource?: string;
  /** Structured context payload. Keys are sorted on hashing. */
  metadata?: Record<string, unknown>;
  /** Hash of the previous entry (links the chain). Empty for the first entry. */
  prevHash: string;
  /** SHA-256 seal covering this entry's contents + the previous hash. */
  hash: string;
}

/** Plain fields supplied by callers when appending. `timestamp` is optional
 * and defaults to the current time if omitted. */
export interface AuditEvent {
  actor: string;
  action: string;
  resource?: string;
  metadata?: Record<string, unknown>;
  timestamp?: string;
}

/** Storage contract. All backends implement this. */
export interface AuditStore {
  append(entry: AuditEntry): Promise<void> | void;
  all(): Promise<AuditEntry[]> | AuditEntry[];
  /** The most recently appended entry, or null for an empty log. */
  last(): Promise<AuditEntry | null> | AuditEntry | null;
}

/** Filter accepted by {@link AuditLogger.query}. All predicates are ANDed. */
export interface AuditFilter {
  actor?: string;
  action?: string;
  resource?: string;
  from?: string;
  to?: string;
  limit?: number;
}

/** Aggregate roll-up from {@link AuditLogger.stats}. */
export interface AuditStats {
  count: number;
  firstSeq: number | null;
  lastSeq: number | null;
  firstTimestamp: string | null;
  lastTimestamp: string | null;
  actors: number;
  actions: number;
}

/** Result of a hash-chain integrity check. */
export interface VerifyResult {
  valid: boolean;
  verifiedUpTo: number;
  firstBadIndex: number | null;
  reason: string;
}
