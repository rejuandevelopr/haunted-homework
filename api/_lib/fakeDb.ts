/**
 * In memory stand in for the database, used by tests only. It understands just the statements the API
 * sends, and throws on anything else so a changed query cannot slip past a test.
 */
import type { Db, Row } from './db';

/** One recorded query. */
export interface RecordedCall {
  readonly text: string;
  readonly params: readonly unknown[];
}

/** A fake `Db`. Set `failWith` to make every query fail. */
export class FakeDb implements Db {
  readonly calls: RecordedCall[] = [];
  readonly counters = new Map<string, { count: number; expiresAt: string }>();
  failWith: Error | null = null;

  async query(text: string, params: readonly unknown[] = []): Promise<Row[]> {
    this.calls.push({ text, params });
    if (this.failWith) throw this.failWith;

    if (text.includes('INSERT INTO rate_limits')) {
      const key = String(params[0]);
      const expiresAt = String(params[1]);
      const existing = this.counters.get(key);
      const count = (existing?.count ?? 0) + 1;
      this.counters.set(key, { count, expiresAt: existing?.expiresAt ?? expiresAt });
      return [{ count }];
    }
    if (text.includes('DELETE FROM rate_limits')) {
      const before = String(params[0]);
      for (const [key, value] of this.counters) if (value.expiresAt < before) this.counters.delete(key);
      return [];
    }
    throw new Error(`FakeDb: unexpected SQL: ${text}`);
  }
}
