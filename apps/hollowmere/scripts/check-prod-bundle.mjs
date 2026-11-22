#!/usr/bin/env node
/**
 * Production bundle check (design section 9.2, requirements 20.4 to 20.6).
 *
 *   npm run check:prod --workspace apps/hollowmere
 *
 * 1. Builds the app with Vite's JS API into a temp folder (`dist` is never touched).
 * 2. Scans every emitted .js and .css file for debug markers. Any match fails the check.
 * 3. Serves the build with `vite preview`, opens it in the installed Chrome through
 *    playwright-core, checks `typeof window.__player === 'undefined'`, presses F3 and
 *    checks that no #debug-overlay element exists.
 *
 * The temp folder, the browser and the preview server are always cleaned up.
 * Exit code 0 on success, 1 on any failure.
 * Set CHROME_PATH if Chrome is not found through the `chrome` channel.
 */
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Strings that must not appear in any production .js or .css file. */
const MARKERS = ['__player', '__game', '__skeletons', 'debug-overlay', 'hlk-debug', '__perf', 'playwright'];

/** Flags shared with scripts/shot.mjs so headless Chrome gets software WebGL. */
const CHROME_ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--hide-scrollbars',
];

/** Every .js and .css file below `dir`. */
async function listBundleFiles(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await listBundleFiles(full)));
    else if (/\.(js|css)$/.test(entry.name)) files.push(full);
  }
  return files;
}

/** Returns one { file, marker } per marker found in each file. */
async function scanBundle(outDir) {
  const found = [];
  const files = await listBundleFiles(outDir);
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    for (const marker of MARKERS) {
      if (text.includes(marker)) found.push({ file: path.relative(outDir, file), marker });
    }
  }
  return { files: files.length, found };
}

/** Asks the OS for a free port so the check never collides with a running dev server. */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** Opens the preview in Chrome and runs the runtime checks. Returns a list of failure messages. */
async function runtimeChecks(url) {
  const failures = [];
  let browser;
  try {
    const launchOptions = process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: 'chrome' };
    browser = await chromium.launch({ ...launchOptions, headless: true, args: CHROME_ARGS });
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    // The game mounts a canvas when it boots; without it the checks below would pass for the wrong reason.
    await page.waitForSelector('canvas', { timeout: 30000 });
    await page.waitForTimeout(1000);

    const playerType = await page.evaluate(() => typeof window.__player);
    if (playerType !== 'undefined') failures.push(`typeof window.__player is "${playerType}", expected "undefined"`);

    await page.keyboard.press('F3');
    await page.waitForTimeout(500);
    const overlayCount = await page.locator('#debug-overlay').count();
    if (overlayCount !== 0) failures.push(`#debug-overlay exists after pressing F3 (${overlayCount} element)`);

    if (pageErrors.length > 0) failures.push(`page errors: ${pageErrors.join(' | ')}`);
  } catch (error) {
    failures.push(`runtime check could not run: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  return failures;
}

async function main() {
  const outDir = await mkdtemp(path.join(os.tmpdir(), 'hlk-prod-check-'));
  let server;
  let failed = false;
  try {
    console.log(`Building production bundle into ${outDir}`);
    await build({
      root,
      mode: 'production',
      logLevel: 'warn',
      build: { outDir, emptyOutDir: true },
    });

    const { files, found } = await scanBundle(outDir);
    console.log(`Scanned ${files} .js and .css files for: ${MARKERS.join(', ')}`);
    if (files === 0) {
      console.error('FAIL: the build emitted no .js or .css files');
      failed = true;
    }
    for (const { file, marker } of found) console.error(`FAIL: marker "${marker}" found in ${file}`);
    if (found.length > 0) failed = true;
    else if (files > 0) console.log('OK: no debug markers in the bundle');

    const port = await freePort();
    server = await preview({
      root,
      mode: 'production',
      logLevel: 'warn',
      build: { outDir },
      preview: { host: '127.0.0.1', port, strictPort: true, open: false },
    });
    const url = `http://127.0.0.1:${port}/`;
    console.log(`Preview server at ${url}, opening Chrome`);

    const failures = await runtimeChecks(url);
    for (const message of failures) console.error(`FAIL: ${message}`);
    if (failures.length > 0) failed = true;
    else console.log('OK: window.__player is undefined and F3 shows no #debug-overlay');
  } catch (error) {
    console.error(`FAIL: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    failed = true;
  } finally {
    if (server) await server.close().catch(() => {});
    await rm(outDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch((error) => {
      console.error(`Could not remove ${outDir}: ${error.message}`);
    });
  }
  console.log(failed ? 'check:prod FAILED' : 'check:prod passed');
  process.exit(failed ? 1 : 0);
}

await main();
