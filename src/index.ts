/**
 * audit-logger — immutable, tamper-evident audit trail for regulatory
 * compliance and security logging.
 *
 * Public API surface. Re-exports the logger, storage backends, hashing
 * utilities, and all types.
 */

export { AuditLogger } from "./logger";
export type { AuditLoggerOptions } from "./logger";
export { MemoryStore, FileStore, RedisStore } from "./stores";
export { buildEntry, hashEntry, verifyChain, canonicalize } from "./hash";
export type {
  AuditEntry,
  AuditEvent,
  AuditFilter,
  AuditStats,
  AuditStore,
  VerifyResult,
} from "./types";
export { createServer } from "./server";
