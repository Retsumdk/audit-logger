/**
 * audit-logger — immutable, tamper-evident audit trail for regulatory
 * compliance and security logging.
 *
 * Public API surface. Re-exports the logger, storage backends, hashing
 * utilities, and all types.
 */

export { AuditLogger } from "./logger.js";
export type { AuditLoggerOptions } from "./logger.js";
export { MemoryStore, FileStore, RedisStore } from "./stores/index.js";
export { buildEntry, hashEntry, verifyChain, canonicalize } from "./hash.js";
export type {
  AuditEntry,
  AuditEvent,
  AuditFilter,
  AuditStats,
  AuditStore,
  VerifyResult,
} from "./types.js";
export { createServer } from "./server.js";
