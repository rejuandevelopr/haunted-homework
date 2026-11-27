import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { API_DIR, ROUTES, bundleRoute } from '../_build/bundle';

// Vercel runs the generated files in api/ with plain Node, not through Vite. These tests do the same: they read
// the committed files, and load them in a separate Node process, so a missing file extension (the bug that made
// the first deploy answer 500) cannot come back unnoticed.

const readOut = (out: string): string => readFileSync(resolve(API_DIR, out), 'utf8').replace(/\r\n/g, '\n');

/** Settings the API reads. They are removed from the child's environment unless a test sets them. */
const API_VARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL', 'DATABASE_URL', 'DATABASE_URL_UNPOOLED', 'IP_HASH_SALT', 'GENERATE_DAILY_CAP', 'ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_MORTIMER', 'TTS_DAILY_CHAR_CAP'];

/** Runs a script as an ES module in a fresh plain Node process and returns what it printed. */
function runInNode(script: string, extraEnv: Record<string, string> = {}): string {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of API_VARS) delete env[name];
  return execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...env, ...extraEnv },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 60_000,
  }).trim();
}

const url = (out: string): string => pathToFileURL(resolve(API_DIR, out)).href;

describe('generated route bundles', () => {
  it.each(ROUTES)('$out matches a fresh bundle of its source (run: npm run build --workspace @hlk/api)', async (route) => {
    expect(readOut(route.out)).toBe(await bundleRoute(route));
  }, 60_000);

  it.each(ROUTES)('$out imports nothing but Node modules, so no file extension can be missing', (route) => {
    const code = readOut(route.out);
    const specifiers = [
      ...[...code.matchAll(/^import\s[^;]*?from\s*["']([^"']+)["']/gm)].map((match) => match[1] ?? ''),
      ...[...code.matchAll(/^import\s*["']([^"']+)["']/gm)].map((match) => match[1] ?? ''),
      ...[...code.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)].map((match) => match[1] ?? ''),
    ];
    expect(specifiers.length).toBeGreaterThan(0);
    for (const specifier of specifiers) expect(specifier, specifier).toMatch(/^node:/);
    expect(code).not.toMatch(/from\s*["']\.{1,2}\//);
  });

  it('keeps the routes apart: only generate carries the Claude client', () => {
    expect(readOut('generate.js')).toContain('@anthropic-ai/sdk');
    expect(readOut('pack/index.js')).not.toContain('@anthropic-ai/sdk');
    expect(readOut('pack/[id].js')).not.toContain('@anthropic-ai/sdk');
    expect(readOut('tts.js')).not.toContain('@anthropic-ai/sdk');
  });

  it('puts no secret value in a bundle', () => {
    // A key shaped like a Claude key, or a connection string with a real user, password and host. Template text
    // in the Neon driver ("postgresql://${user}:${password}@") has `$` in it and is not a credential.
    for (const route of ROUTES) {
      expect(readOut(route.out)).not.toMatch(/sk-ant-[A-Za-z0-9_-]{20,}|postgres(ql)?:\/\/[^\s"'`$:@]+:[^\s"'`$@]+@[^\s"'`$/]+/);
    }
  });
});

describe('generated route bundles, loaded by plain Node', () => {
  it.each([
    ['generate.js', ['POST']],
    ['pack/index.js', ['POST']],
    ['pack/[id].js', ['GET']],
    ['tts.js', ['POST']],
  ] as const)('%s loads and exports exactly %j', (out, names) => {
    const printed = runInNode(`const m = await import(${JSON.stringify(url(out))}); console.log(JSON.stringify(Object.keys(m).sort()));`);
    expect(JSON.parse(printed)).toEqual([...names]);
  }, 60_000);

  it('answers 503 JSON, not a crash, when the settings are missing', () => {
    const script = (out: string, call: string): string => `
      const m = await import(${JSON.stringify(url(out))});
      const response = await ${call};
      const body = await response.json();
      console.log(JSON.stringify({ status: response.status, code: body.error.code }));`;
    const post = (out: string): string => script(out, `m.POST(new Request('https://x.test/api', { method: 'POST' }))`);
    expect(JSON.parse(runInNode(post('generate.js')))).toEqual({ status: 503, code: 'upstream_unavailable' });
    expect(JSON.parse(runInNode(post('pack/index.js')))).toEqual({ status: 503, code: 'upstream_unavailable' });
    expect(JSON.parse(runInNode(post('tts.js')))).toEqual({ status: 503, code: 'upstream_unavailable' });
    expect(JSON.parse(runInNode(script('pack/[id].js', `m.GET(new Request('https://x.test/api/pack/AbCdEfGhIj'))`)))).toEqual({
      status: 503,
      code: 'upstream_unavailable',
    });
  }, 120_000);

  it('runs the whole load path: a bad id gets a 404 JSON answer without touching the database', () => {
    // A made up address: the Neon client is created but never connects, because a bad id is refused first.
    const printed = runInNode(
      `const m = await import(${JSON.stringify(url('pack/[id].js'))});
       const response = await m.GET(new Request('https://x.test/api/pack/short'));
       const body = await response.json();
       console.log(JSON.stringify({ status: response.status, code: body.error.code, cache: response.headers.get('cache-control') }));`,
      { DATABASE_URL: 'postgres://nobody:nothing@db.invalid/none' },
    );
    expect(JSON.parse(printed)).toEqual({ status: 404, code: 'not_found', cache: 'no-store' });
  }, 60_000);

  it('runs the save path as far as the checks: a request that is not JSON gets 415', () => {
    const printed = runInNode(
      `const m = await import(${JSON.stringify(url('pack/index.js'))});
       const response = await m.POST(new Request('https://x.test/api/pack', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' }));
       const body = await response.json();
       console.log(JSON.stringify({ status: response.status, code: body.error.code }));`,
      { DATABASE_URL: 'postgres://nobody:nothing@db.invalid/none', IP_HASH_SALT: 'test-salt' },
    );
    expect(JSON.parse(printed)).toEqual({ status: 415, code: 'bad_request' });
  }, 60_000);

  it('runs the generate path as far as the checks: a request that is not JSON gets 415', () => {
    const printed = runInNode(
      `const m = await import(${JSON.stringify(url('generate.js'))});
       const response = await m.POST(new Request('https://x.test/api/generate', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' }));
       const body = await response.json();
       console.log(JSON.stringify({ status: response.status, code: body.error.code }));`,
      { ANTHROPIC_API_KEY: 'not-a-real-key', DATABASE_URL: 'postgres://nobody:nothing@db.invalid/none', IP_HASH_SALT: 'test-salt', GENERATE_DAILY_CAP: '5' },
    );
    expect(JSON.parse(printed)).toEqual({ status: 415, code: 'bad_request' });
  }, 60_000);
});
