// Runs the SQL migration files in this folder, in name order, with the direct (non-pooled) Neon URL.
// Usage from the repo root: npm run db:migrate --workspace api
// To target another branch, set DATABASE_URL_UNPOOLED in your shell first. The URL is never printed.
import { neon } from '@neondatabase/serverless';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const url = process.env.DATABASE_URL_UNPOOLED;
if (!url) {
  console.error('DATABASE_URL_UNPOOLED is not set. Run `neon env pull` or set it in your shell.');
  process.exit(1);
}

const sql = neon(url);
const dir = fileURLToPath(new URL('.', import.meta.url));
const files = readdirSync(dir)
  .filter((name) => name.endsWith('.sql'))
  .sort();

console.log(`Migrating ${new URL(url).hostname}`);
for (const file of files) {
  const statements = readFileSync(join(dir, file), 'utf8')
    .split(/^--;\s*$/m)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  for (const statement of statements) {
    await sql.query(statement);
  }
  console.log(`  ${file}: ${statements.length} statements ok`);
}
