#!/usr/bin/env node
/**
 * Per frame allocation check (design section 12.2, requirement 19.4).
 *
 *   npm run dev --workspace apps/hollowmere -- --port 5199     (in another terminal)
 *   npm run alloc --workspace apps/hollowmere
 *
 * Opens Chrome through playwright-core, loads `?zone=2&stress=1&perf=1&seed=1&screen=play` on the dev server
 * (the busiest Zone 2: 5 wisps and the skeleton cap), lets the zone settle and then, for 60 seconds, records
 * with the Chrome DevTools Protocol:
 *
 *   1. `HeapProfiler.startSampling` with a small interval and the objects that were already collected by minor
 *      and major GC included. This is the allocation timeline: every sampled allocation, with the call stack that
 *      made it, even when the object died a frame later.
 *   2. `Performance.getMetrics` `JSHeapUsedSize` every few milliseconds, after a forced GC at the start and at the
 *      end. A sawtooth (the heap climbs, then drops at a minor GC) means per frame garbage; a flat line means none.
 *      The sum of the rises, divided by the frames, is the bytes allocated per frame.
 *
 * It then prints the sampled allocations grouped by function, split into game code (`/src/`), three.js and
 * other libraries, the bytes per frame, and the sawtooth. A sampling profile is statistical: with a 256 byte
 * interval it sees every call site that allocates a few bytes per frame within a minute.
 *
 * Only the dev server serves `window.__perf` (the frame counter). A dev build also runs `Debug.endFrame` and the
 * perf stats, which are dev only; they show up under `src/ui/Debug.ts` and `src/debug/` and are not shipped.
 *
 * Options (flags or environment):
 *   --port=5199      ALLOC_PORT      dev server port (default 5199)
 *   --url=<origin>   ALLOC_URL       full origin instead of http://localhost:<port>
 *   --seconds=60     ALLOC_SECONDS   seconds recorded (default 60)
 *   --zone=2         ALLOC_ZONE      zone number 1 to 4 (default 2)
 *   --interval=256   ALLOC_INTERVAL  sampling interval in bytes (default 256)
 *   --headless       ALLOC_HEADLESS=1  run headless (allocation counts do not depend on the GPU, the frame rate does)
 *   --top=30         ALLOC_TOP       rows printed per table (default 30)
 *   --no-sampling                    heap size only (no sampling profiler), the cleaner sawtooth
 * Set CHROME_PATH if Chrome is not found through the `chrome` channel.
 */
import { chromium } from 'playwright-core';

function option(name, envName, fallback) {
  const prefix = `--${name}=`;
  const flag = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  if (flag !== undefined) return flag.slice(prefix.length);
  return process.env[envName] ?? fallback;
}

const port = option('port', 'ALLOC_PORT', '5199');
const origin = option('url', 'ALLOC_URL', `http://localhost:${port}`).replace(/\/+$/, '');
const seconds = Number(option('seconds', 'ALLOC_SECONDS', '60'));
const zone = Number(option('zone', 'ALLOC_ZONE', '2'));
const interval = Number(option('interval', 'ALLOC_INTERVAL', '256'));
const top = Number(option('top', 'ALLOC_TOP', '30'));
const headless = process.argv.includes('--headless') || process.env.ALLOC_HEADLESS === '1';
/** `--no-sampling` records the heap size only. The sampling profiler slows the page, so this is the cleaner sawtooth. */
const sampling = !process.argv.includes('--no-sampling');

if (![seconds, interval, top].every((n) => Number.isFinite(n) && n > 0) || ![1, 2, 3, 4].includes(zone)) {
  console.error('FAIL: bad options. --seconds, --interval and --top must be positive numbers, --zone from 1 to 4.');
  process.exit(1);
}

const SETTLE_FRAMES = 60;
const SETTLE_SECONDS = 4;
/**
 * Milliseconds between `JSHeapUsedSize` samples. Short, so that every young generation collection shows as its own
 * drop: the sum of the rises is then close to the bytes allocated (the heap is back to its start size after the
 * forced GC at the end, so what rose and was not freed is nothing).
 */
const METRIC_EVERY_MS = 5;

const CHROME_ARGS = [
  '--ignore-gpu-blocklist',
  '--window-size=1920,1180',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--js-flags=--expose-gc',
];

/** Walks the sampling profile tree, adding `selfSize` per call frame and keeping the caller chain of each. */
function collect(profile) {
  const sites = new Map();
  const visit = (node, stack) => {
    const frame = node.callFrame;
    const name = frame.functionName === '' ? '(anonymous)' : frame.functionName;
    const url = frame.url.replace(/^https?:\/\/[^/]+/, '');
    const here = `${name} ${url}:${frame.lineNumber + 1}`;
    if (node.selfSize > 0) {
      let site = sites.get(here);
      if (site === undefined) {
        site = { name, url, line: frame.lineNumber + 1, bytes: 0, callers: new Map() };
        sites.set(here, site);
      }
      site.bytes += node.selfSize;
      // The nearest caller in game code, which is where a fix goes.
      let caller = '';
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].url.includes('/src/')) {
          caller = `${stack[i].name} ${stack[i].url}:${stack[i].line}`;
          break;
        }
      }
      site.callers.set(caller, (site.callers.get(caller) ?? 0) + node.selfSize);
    }
    stack.push({ name, url, line: frame.lineNumber + 1 });
    for (const child of node.children) visit(child, stack);
    stack.pop();
  };
  visit(profile.head, []);
  return [...sites.values()];
}

function group(site) {
  if (site.url.includes('/src/')) return 'game';
  if (site.url.includes('three')) return 'three';
  if (site.url === '') return 'native';
  return 'library';
}

const kb = (bytes) => (bytes / 1024).toFixed(1);

async function main() {
  try {
    const response = await fetch(`${origin}/`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    console.error(`FAIL: cannot reach ${origin} (${error instanceof Error ? error.message : String(error)}).`);
    console.error('Start the dev server first: npm run dev --workspace apps/hollowmere -- --port ' + port);
    process.exit(1);
  }

  const launchOptions = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' };
  const browser = await chromium.launch({ ...launchOptions, headless, args: CHROME_ARGS });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.bringToFront();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console.error ${message.text()}`);
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');

    const url = `${origin}/?zone=${zone}&stress=1&perf=1&seed=1&screen=play`;
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('canvas', { timeout: 30000 });
    await page.waitForFunction((n) => window.__perf !== undefined && window.__perf.frames >= n, SETTLE_FRAMES, {
      timeout: 60000,
    });
    // The stress mode spawns its wisps and skeletons on the first playing frame; the zone builds in the background.
    await page.waitForTimeout(SETTLE_SECONDS * 1000);

    const heapUsed = async () => {
      const { metrics } = await cdp.send('Performance.getMetrics');
      return metrics.find((m) => m.name === 'JSHeapUsedSize').value;
    };

    // `__perf.frames` stops at its 1800 frame window, so count frames with a requestAnimationFrame counter of
    // our own (the game loop is a requestAnimationFrame loop too, so this is the frame count of the game).
    await page.evaluate(() => {
      const counter = { frames: 0 };
      window.__allocFrames = counter;
      const tick = () => {
        counter.frames += 1;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      window.__perf.reset();
    });
    await cdp.send('HeapProfiler.collectGarbage');
    const startFrames = await page.evaluate(() => window.__allocFrames.frames);
    const startHeap = await heapUsed();
    if (sampling) {
      await cdp.send('HeapProfiler.startSampling', {
        samplingInterval: interval,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
      });
    }
    console.log(
      `Recording ${seconds} s of ${url} (${headless ? 'headless' : 'headed'} Chrome, ` +
        `${sampling ? `sampling interval ${interval} bytes` : 'heap size only, no sampling profiler'})...`,
    );

    const samples = [];
    const began = Date.now();
    while (Date.now() - began < seconds * 1000) {
      samples.push({ t: (Date.now() - began) / 1000, bytes: await heapUsed() });
      await new Promise((resolve) => setTimeout(resolve, METRIC_EVERY_MS));
    }
    const profile = sampling ? (await cdp.send('HeapProfiler.stopSampling')).profile : null;
    const frames = (await page.evaluate(() => window.__allocFrames.frames)) - startFrames;
    const fps = frames / seconds;
    await cdp.send('HeapProfiler.collectGarbage');
    const endHeap = await heapUsed();

    // Heap sawtooth: climbs between collections, drops at each one. Count drops of 256 KB or more.
    let drops = 0;
    let dropped = 0;
    let climbed = 0;
    let peak = 0;
    for (let i = 1; i < samples.length; i += 1) {
      const delta = samples[i].bytes - samples[i - 1].bytes;
      if (delta < -256 * 1024) {
        drops += 1;
        dropped += -delta;
      } else if (delta > 0) {
        climbed += delta;
      }
      if (samples[i].bytes > peak) peak = samples[i].bytes;
    }

    console.log('');
    console.log(`Frames: ${frames} in ${seconds} s (${fps.toFixed(1)} frames per second), page errors: ${errors.length}`);
    console.log(
      `Heap: ${kb(startHeap)} KB after GC at the start, ${kb(endHeap)} KB after GC at the end, peak ${kb(peak)} KB; ` +
        `${samples.length} samples, ${drops} drops of 256 KB or more (${kb(dropped)} KB freed), ${kb(climbed)} KB climbed ` +
        `(${(climbed / Math.max(frames, 1)).toFixed(0)} bytes per frame)`,
    );
    if (profile === null) return;

    const sites = collect(profile).sort((a, b) => b.bytes - a.bytes);
    const total = sites.reduce((sum, s) => sum + s.bytes, 0);
    const byGroup = { game: 0, three: 0, library: 0, native: 0 };
    for (const site of sites) byGroup[group(site)] += site.bytes;

    console.log(
      `Sampled allocations: ${kb(total)} KB in total, ${((total / Math.max(frames, 1))).toFixed(1)} bytes per frame ` +
        `(game ${kb(byGroup.game)} KB, three ${kb(byGroup.three)} KB, other libraries ${kb(byGroup.library)} KB, native ${kb(byGroup.native)} KB)`,
    );
    for (const [label, key] of [
      ['Game code (src/)', 'game'],
      ['three.js', 'three'],
      ['Other libraries and native', null],
    ]) {
      const rows = sites.filter((s) => (key === null ? group(s) === 'library' || group(s) === 'native' : group(s) === key));
      console.log('');
      console.log(`${label}: ${rows.length} call sites`);
      for (const site of rows.slice(0, top)) {
        const perFrame = site.bytes / Math.max(frames, 1);
        console.log(`  ${kb(site.bytes).padStart(9)} KB  ${perFrame.toFixed(1).padStart(8)} B/frame  ${site.name}  ${site.url}:${site.line}`);
        if (key !== 'game') {
          const [caller] = [...site.callers.entries()].sort((a, b) => b[1] - a[1]);
          if (caller !== undefined && caller[0] !== '') console.log(`${' '.repeat(36)}from game code: ${caller[0]}`);
        }
      }
    }
    if (errors.length > 0) {
      console.log('');
      console.log(`Page errors (${errors.length}):`);
      for (const message of errors.slice(0, 10)) console.log(`  ${message}`);
    }
  } finally {
    await browser.close().catch(() => {});
  }
}

await main();
