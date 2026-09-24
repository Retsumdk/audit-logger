import type { AuditEntry, AuditStore } from "../types.js";
import type { Redis } from "ioredis";

async function connect(redis: string | Redis): Promise<Redis> {
  if (typeof redis === "string") {
    const mod = await import("ioredis");
    const RedisClient = (mod as { default?: unknown }).default ?? mod;
    return new (RedisClient as new (url: string) => Redis)(redis);
  }
  return redis;
}

async function drain(client: Redis, key: string): Promise<AuditEntry[]> {
  const tokens = await client.lrange(key, 0, -1);
  return tokens.map((t) => JSON.parse(t) as AuditEntry);
}

async function restoreTail(client: Redis, key: string, tail: AuditEntry[]): Promise<void> {
  if (tail.length > 0) {
    await client.rpush(key, ...tail.map((e) => JSON.stringify(e)));
  }
}

/**
 * Distributed store backed by a Redis list. Chain integrity is delegated to
 * the caller (re-hydration must re-verify, since the list is ordered but not
 * self-validating).
 */
export class RedisStore implements AuditStore {
  private readonly client: Redis;
  private readonly key: string;

  private constructor(client: Redis, key: string) {
    this.client = client;
    this.key = key;
  }

  static async create(config: string | Redis, key = "audit:log"): Promise<RedisStore> {
    const client = await connect(config);
    return new RedisStore(client, key);
  }

  async append(entry: AuditEntry): Promise<void> {
    await this.client.rpush(this.key, JSON.stringify(entry));
  }

  async all(): Promise<AuditEntry[]> {
    return drain(this.client, this.key);
  }

  async last(): Promise<AuditEntry | null> {
    const token = await this.client.lindex(this.key, -1);
    return token ? (JSON.parse(token) as AuditEntry) : null;
  }

  /** Delete the key and push back only the given tail (used for repair). */
  async resetWith(tail: AuditEntry[]): Promise<void> {
    await this.client.del(this.key);
    await restoreTail(this.client, this.key, tail);
  }
}
