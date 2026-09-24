# audit-logger

[![CI](https://github.com/Retsumdk/audit-logger/workflows/CI/badge.svg)](https://github.com/Retsumdk/audit-logger/actions)
[![TypeScript](https://img.shields.io/badge/typescript-5.6-blue.svg)](https://www.typescriptlang.org/)
[![Bun](https://img.shields.io/badge/runtime-bun-black.svg)](https://bun.sh)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE)

An immutable, **tamper-evident audit trail** for regulatory compliance and
security logging. Every entry is sealed into a SHA-256 **hash chain**, so any
post-hoc modification — even a single changed byte in the middle of the log —
is detected the moment the chain is re-verified.

Built for TypeScript on Bun (works with any fetch-compatible runtime too).

## Why it matters

Audit logs are only useful if you can **prove** they are intact. A log that
can be edited silently is indistinguishable from a log that was never written
— which defeats the entire purpose of compliance (SOC 2, ISO 27001, GDPR,
finance), incident forensics, and security response. Most logging libraries
store plain JSON with no integrity guarantee: a database admin or a compromised
process can rewrite history unnoticed.

`audit-logger` solves this with a construction borrowed from blockchains and
tamper-evident registers: a **Merkle-style hash chain**. Each entry stores the
hash of the previous entry, forming an unbroken link from the first record to
the last. Rewriting any entry breaks every subsequent link.

## How it works

```
event ──► canonicalize (sorted keys, stable serialization)
              │
              ▼
        SHA-256(input + prevHash) ──► sealed AuditEntry
                                       seq, timestamp, actor, action,
                                       resource, metadata, prevHash, hash
              │
              ▼
         append to store (memory / JSONL file / Redis list)

verify() ──► recompute every hash, check each prevHash link ──► valid | firstBadIndex
```

Key guarantees:

- **Append-only**: entries are never mutated in place; a `MemoryStore` /
  `FileStore` only ever push.
- **Order-stable hashing**: metadata object keys are sorted before
  canonicalization, so `{id:3, role:"admin"}` hashes identically to
  `{role:"admin", id:3}` — but a changed value, field, actor, or timestamp
  always changes the hash.
- **Tamper-evident**: `verify()` walks the whole chain and reports exactly
  where the log diverges from what it should be (`firstBadIndex`).

## Features

- Pure SHA-256 hash chaining via Node's built-in `node:crypto` — no crypto deps.
- Three swappable backends via a small `AuditStore` contract:
  memory, append-only JSONL file, or distributed Redis list.
- Monotonic sequence numbers and ISO-8601 timestamps on every entry.
- Filtered querying (actor / action / resource / time range / limit) and `tail(n)`.
- Integrity `verify()` with an exact divergence point.
- Aggregate `stats()` roll-up.
- Optional zero-setup HTTP API (`/api/audit`, `/api/audit/verify`, `/api/audit/stats`).
- Zero runtime dependencies (Redis support is lazy-loaded via `ioredis`).

## Installation

```bash
bun add audit-logger
```

> This package is not published to npm. Install from GitHub:
>
> ```bash
> npm install github:Retsumdk/audit-logger
> ```
>
> The repo ships a `prepare` script, so the git install compiles `dist/` automatically.

Or clone and develop locally:

```bash
git clone https://github.com/Retsumdk/audit-logger.git
cd audit-logger
bun install
bun test          # 10 tests / 35 assertions
```

## Quick start

```ts
import { AuditLogger, FileStore } from "audit-logger";

const logger = new AuditLogger({ store: new FileStore("./audit.jsonl") });

await logger.append({
  actor: "svc-orders",
  action: "order.refund",
  resource: "order:42",
  metadata: { amount: 99, currency: "USD" },
});

const report = await logger.verify();
console.log(report.valid); // true
```

Re-open the same file later from a fresh process: it hydrates the appended
entries, continues numbering, and _still_ verifies intact — proving nothing was
tampered with across restarts.

## Library API

```ts
new AuditLogger({ store? })           // store defaults to in-memory

await logger.append(event)            // → sealed AuditEntry (seq, prevHash, hash)
await logger.query(filter)            // → AuditEntry[]
await logger.tail(n)                  // → last n entries
await logger.verify()                 // → { valid, verifiedUpTo, firstBadIndex, reason }
await logger.stats()                  // → { count, firstSeq, lastSeq, actors, actions, ... }

import { MemoryStore, FileStore, RedisStore } from "audit-logger";
```

`AuditStore` is tiny — implement your own backend in ~20 lines if you need
Postgres, S3, or a message bus:

```ts
interface AuditStore {
  append(entry: AuditEntry): Promise<void> | void;
  all(): Promise<AuditEntry[]> | AuditEntry[];
  last(): Promise<AuditEntry | null> | AuditEntry | null;
}
```

## CLI

```bash
audit-logger append --actor alice --action login --file audit.jsonl
audit-logger query  --actor alice          --file audit.jsonl
audit-logger verify                        --file audit.jsonl
audit-logger stats                         --file audit.jsonl
audit-logger serve  --port 8080            --file audit.jsonl
```

`verify` exits non-zero if the chain is broken — drop it into a cron job or a
pre-flight check for continuous integrity monitoring.

## HTTP API

Start with `audit-logger serve` (or `createServer(logger)` in your own app):

| Method | Path                  | Description                              |
|--------|-----------------------|------------------------------------------|
| GET    | `/health`             | Liveness check                           |
| POST   | `/api/audit`          | Append an entry (`actor`+`action` required) |
| GET    | `/api/audit`          | List entries (`?actor=&action=&limit=`)  |
| GET    | `/api/audit/verify`   | Integrity report                         |
| GET    | `/api/audit/stats`    | Roll-up statistics                       |

## Related repos

- [feature-flag-service](https://github.com/Retsumdk/feature-flag-service) — flag evaluation with rollouts and audit events
- [api-response-compressor](https://github.com/Retsumdk/api-response-compressor) — RFC 9110 response negotiation & compression
- [distributed-lock-manager](https://github.com/Retsumdk/distributed-lock-manager) — shared/exclusive lock leases with ownership tokens

## License

MIT License — see [LICENSE](LICENSE). Built by [Retsumdk](https://github.com/Retsumdk).
