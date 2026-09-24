import { appendFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import type { AuditEntry, AuditStore } from "../types.js";

/**
 * Append-only JSONL store. Each entry is one line. Writes are O(1) appends;
 * reads load the whole file. Chain integrity is verified lazily by the
 * {@link AuditLogger.verify} method.
 */
export class FileStore implements AuditStore {
  private readonly entries: AuditEntry[];
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
    if (existsSync(file)) {
      const content = readFileSync(file, "utf-8");
      this.entries = content
        .split("\n")
        .filter((l) => l.trim().length > 0)
        .map((l, i) => {
          try {
            return JSON.parse(l) as AuditEntry;
          } catch {
            throw new Error(`audit-logger: malformed JSONL at line ${i + 1} of ${file}`);
          }
        });
    } else {
      this.entries = [];
    }
  }

  async append(entry: AuditEntry): Promise<void> {
    await appendFile(this.file, JSON.stringify(entry) + "\n", "utf-8");
    this.entries.push(entry);
  }

  all(): AuditEntry[] {
    return this.entries;
  }

  last(): AuditEntry | null {
    return this.entries.length > 0
      ? this.entries[this.entries.length - 1]!
      : null;
  }
}
