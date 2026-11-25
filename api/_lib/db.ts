/**
 * The one database door. Handlers use the small `Db` interface, so tests pass a fake and never touch a network.
 */
import { neon } from '@neondatabase/serverless';

/** One row from a query. */
export type Row = Record<string, unknown>;

/** Runs one parameterised SQL statement and returns its rows. Values always go in `params`, never in the text. */
export interface Db {
  query(text: string, params?: readonly unknown[]): Promise<Row[]>;
}

/**
 * Connects to Neon over HTTP. Each call is one stateless statement, which is all this API needs.
 *
 * @param databaseUrl The pooled `DATABASE_URL`.
 */
export function createNeonDb(databaseUrl: string): Db {
  const sql = neon(databaseUrl);
  return {
    async query(text, params = []) {
      return (await sql.query(text, [...params])) as Row[];
    },
  };
}
