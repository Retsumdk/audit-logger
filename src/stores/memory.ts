import type { AuditEntry, AuditStore } from "../types.js";

/** In-memory store. Entries are kept in insertion order. */
export class MemoryStore implements AuditStore {
  private readonly entries: AuditEntry[] = [];

  append(entry: AuditEntry): void {
    this.entries.push(entry);
  }

  all(): AuditEntry[] {
    return [...this.entries];
  }

  last(): AuditEntry | null {
    return this.entries.length > 0
      ? this.entries[this.entries.length - 1]!
      : null;
  }
}
