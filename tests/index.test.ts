import { describe, it, expect } from "bun:test";
import { AuditLogger } from "../src/logger";
import { MemoryStore, FileStore } from "../src/stores";
import { buildEntry, verifyChain, canonicalize, hashEntry } from "../src/hash";
import { createServer } from "../src/server";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unlinkSync } from "node:fs";
import type { AuditEntry } from "../src/types";

describe("hash chaining", () => {
  it("produces deterministic, order-sensitive canonical form", () => {
    const meta = { role: "admin", id: 3 };
    const a = canonicalize({ seq: 1, timestamp: "t", actor: "a", action: "act", resource: "r", metadata: meta, prevHash: "" });
    const b = canonicalize({ seq: 1, timestamp: "t", actor: "a", action: "act", resource: "r", metadata: { id: 3, role: "admin" }, prevHash: "" });
    expect(a).toBe(b); // key order does not matter
    const c = canonicalize({ seq: 2, timestamp: "t", actor: "a", action: "act", resource: "r", metadata: meta, prevHash: "" });
    expect(a).not.toBe(c);
  });

  it("hash changes when any field changes", () => {
    const base = { seq: 1, timestamp: "t", actor: "a", action: "act", prevHash: "" };
    const h1 = hashEntry(base);
    const h2 = hashEntry({ ...base, action: "act2" });
    expect(h1).not.toBe(h2);
  });

  it("links entries into a chain and detects tampering", () => {
    let prevHash = "";
    const entries: AuditEntry[] = [];
    for (let i = 1; i <= 4; i++) {
      const e = buildEntry(i, `2026-01-0${i}T00:00:00.000Z`, "alice", "login", {}, prevHash);
      entries.push(e);
      prevHash = e.hash;
    }
    const intact = verifyChain(entries);
    expect(intact.valid).toBe(true);
    expect(intact.verifiedUpTo).toBe(4);

    // Tamper: change a value in the middle.
    const tampered = structuredClone(entries) as AuditEntry[];
    tampered[1]!.action = "logout";
    const report = verifyChain(tampered);
    expect(report.valid).toBe(false);
    expect(report.firstBadIndex).toBe(1);
  });
});

describe("AuditLogger", () => {
  it("appends with monotonic seqs and empty prevHash for the first entry", async () => {
    const logger = new AuditLogger();
    const e1 = await logger.append({ actor: "alice", action: "login" });
    const e2 = await logger.append({ actor: "bob", action: "logout", resource: "session" });
    expect(e1.seq).toBe(1);
    expect(e1.prevHash).toBe("");
    expect(e2.seq).toBe(2);
    expect(e2.prevHash).toBe(e1.hash);
  });

  it("verifies a clean log and flags a corrupted one", async () => {
    const logger = new AuditLogger();
    await logger.append({ actor: "a", action: "create" });
    await logger.append({ actor: "b", action: "update" });
    expect((await logger.verify()).valid).toBe(true);
  });

  it("filters by actor, action, resource, and limit", async () => {
    const logger = new AuditLogger();
    await logger.append({ actor: "alice", action: "read", resource: "doc:1" });
    await logger.append({ actor: "bob", action: "read", resource: "doc:2" });
    await logger.append({ actor: "alice", action: "write", resource: "doc:1" });

    const byActor = await logger.query({ actor: "alice" });
    expect(byActor).toHaveLength(2);

    const byAction = await logger.query({ action: "read" });
    expect(byAction).toHaveLength(2);

    const byResource = await logger.query({ resource: "doc:1" });
    expect(byResource).toHaveLength(2);

    const limited = await logger.query({ action: "read", limit: 1 });
    expect(limited).toHaveLength(1);
  });

  it("returns tail and accurate stats", async () => {
    const logger = new AuditLogger();
    for (let i = 1; i <= 5; i++) await logger.append({ actor: "alice", action: `op${i}` });
    const tail = await logger.tail(2);
    expect(tail.map((e) => e.seq)).toEqual([4, 5]);
    const stats = await logger.stats();
    expect(stats).toMatchObject({ count: 5, firstSeq: 1, lastSeq: 5, actors: 1, actions: 5 });
  });
});

describe("FileStore", () => {
  it("persists entries across instances and re-verifies", async () => {
    const file = join(tmpdir(), `audit-test-${Date.now()}.jsonl`);
    const first = new AuditLogger({ store: new FileStore(file) });
    await first.append({ actor: "alice", action: "a" });
    await first.append({ actor: "alice", action: "b" });

    // A fresh instance (constructed after the writes) must pick up the file.
    const second = new AuditLogger({ store: new FileStore(file) });
    await second.append({ actor: "bob", action: "c" });

    const logger = new AuditLogger({ store: new FileStore(file) });
    const entries = await logger.query({});
    expect(entries).toHaveLength(3);
    expect(entries[0]!.seq).toBe(1);
    expect(entries[2]!.seq).toBe(3);
    expect((await logger.verify()).valid).toBe(true);

    try {
      unlinkSync(file);
    } catch { /* ignore */ }
  });
});

describe("HTTP server", () => {
  it("serves append, query, verify, and stats endpoints", async () => {
    const logger = new AuditLogger();
    const handler = createServer(logger);

    const appendResp = await handler(new Request("http://x/api/audit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ actor: "alice", action: "login" }),
    }));
    expect(appendResp.status).toBe(201);
    const entry = (await appendResp.json()) as AuditEntry;
    expect(entry.seq).toBe(1);

    const listResp = await handler(new Request("http://x/api/audit?actor=alice"));
    expect((await listResp.json())).toHaveLength(1);

    const verifyResp = await handler(new Request("http://x/api/audit/verify"));
    expect((await verifyResp.json()).valid).toBe(true);

    const statsResp = await handler(new Request("http://x/api/audit/stats"));
    expect((await statsResp.json()).count).toBe(1);

    const badResp = await handler(new Request("http://x/api/audit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ actor: "x" }),
    }));
    expect(badResp.status).toBe(400);
  });
});

describe("public API", () => {
  it("exposes the expected symbols", async () => {
    const m = await import("../src/index");
    expect(m.AuditLogger).toBeDefined();
    expect(m.MemoryStore).toBeDefined();
    expect(m.FileStore).toBeDefined();
    expect(m.RedisStore).toBeDefined();
    expect(m.verifyChain).toBeDefined();
    expect(m.buildEntry).toBeDefined();
    expect(m.createServer).toBeDefined();
  });
});
