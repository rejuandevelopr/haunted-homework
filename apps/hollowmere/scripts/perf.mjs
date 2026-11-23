#!/usr/bin/env node
/**
 * Performance check (design section 12.4, requirements 19.1 to 19.3).
 *
 *   npm run dev --workspace apps/hollowmere -- --port 5199     (in another terminal)
 *   npm run perf --workspace apps/hollowmere
 *
 * 1. Opens headed Chrome with the GPU (not SwiftShader) at 1920 x 1080 through playwright-core.
 * 2. For each zone 1 to 4 it loads `?zone=N&stress=1&perf=1&seed=1&screen=play` on the dev server, lets the
 *    zone settle, resets `window.__perf` and records for 30 seconds. `screen=play` skips the title so the
 *    stress mode (maximum wisps and skeletons of the zone) is applied.
 * 3. It sums `transferSize` of every resource that finished loading before `performance.mark('hlk-title-ready')`
 *    on a plain load of the game (no query), in a fresh browser context so nothing comes from the cache.
 * 4. It prints a table and exits with code 1 when `fpsAvg < 60`, `drawCallsMax >= 300` or the first load is
 *    15 MB or more. A missing `hlk-title-ready` mark or an unreachable server is also a failure.
 *
 * `window.__perf`, `window.__wisps` and `window.__skeletons` exist in dev builds only, so this needs the dev
 * server. Frame rate on a CI machine is not the frame rate of a mid range laptop: run it on the laptop for the
 * fps numbers. The draw call and first load numbers do not depend on the machine, but the dev server serves
 * unbundled modules, so its first load is larger than a production build.
 *
 * Options (flags or environment):
 *   --port=5199     PERF_PORT      dev server port (default 5199)
 *   --url=<origin>  PERF_URL       full origin instead of http://localhost:<port> (for example a `vite preview` URL)
 *   --load-url=<origin> PERF_LOAD_URL  origin used for the first load check only (default: same as --url).
 *                                  Point it at `vite preview` of a production build: the dev server's first
 *                                  load is bigger, and on a dev server it is reported but does not fail.
 *   --seconds=30    PERF_SECONDS   seconds recorded per zone (default 30)
 *   --zones=1,2,3,4 PERF_ZONES     zones to measure (default all four)
 * Set CHROME_PATH if Chrome is not found through the `chrome` channel.
 */
import { chromium } from 'playwright-core';

const MARK = 'hlk-title-ready';

/** Budgets (requirements 19.1 to 19.3). */
const FPS_MIN = 60;
const DRAW_CALLS_CEILING = 300;
const FIRST_LOAD_CEILING_BYTES = 15 * 1024 * 1024;

/** Frames to wait for after the zone shows, and seconds to let stress spawns and the first frames settle. */
const SETTLE_FRAMES = 60;
const SETTLE_SECONDS = 3;

/** Seconds recorded with 1 wisp and with 5 wisps for the wisp draw call comparison (requirement 19.6). */
const WISP_SETTLE_SECONDS = 2;

/** At most this many more draw calls with 5 wisps than with 1 (requirement 19.6). */
const WISP_DRAW_CALL_GROWTH = 2;
/** A frame this long (ms) in the wall clock counter means Chrome throttled the window to about 1 Hz. */
const THROTTLED_FRAME_MS = 900;

function option(name, envName, fallback) {
  const prefix = `--${name}=`;
  const flag = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  if (flag !== undefined) return flag.slice(prefix.length);
  return process.env[envName] ?? fallback;
}

const port = option('port', 'PERF_PORT', '5199');
const origin = option('url', 'PERF_URL', `http://localhost:${port}`).replace(/\/+$/, '');
const loadOrigin = option('load-url', 'PERF_LOAD_URL', origin).replace(/\/+$/, '');
const seconds = Number(option('seconds', 'PERF_SECONDS', '30'));
const zones = option('zones', 'PERF_ZONES', '1,2,3,4')
  .split(',')
  .map((value) => Number(value.trim()));

if (!Number.isFinite(seconds) || seconds <= 0 || zones.length === 0 || !zones.every((z) => [1, 2, 3, 4].includes(z))) {
  console.error('FAIL: bad options. --seconds must be a positive number and --zones a list from 1 to 4.');
  process.exit(1);
}

/** Flags that keep a headed window running at full speed while it is measured. */
const CHROME_ARGS = [
  '--ignore-gpu-blocklist',
  '--window-size=1920,1180',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
];

const MB = 1024 * 1024;
const mb = (bytes) => (bytes / MB).toFixed(2);

/** Runs before any page script: a dev server loads hundreds of modules, more than the default 250 entry buffer. */
function enlargeResourceBuffer() {
  performance.setResourceTimingBufferSize(10000);
}

async function newPage(browser, errors, label) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.addInitScript(enlargeResourceBuffer);
  // A new headed window can open behind others. Chrome then throttles requestAnimationFrame to 1 Hz and
  // the numbers say nothing about the game.
  await page.bringToFront();
  page.on('pageerror', (error) => errors.push(`${label}: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${label}: console.error ${message.text()}`);
  });
  return { context, page };
}

/** Records one zone and returns its numbers. */
async function measureZone(browser, zone, errors) {
  const { context, page } = await newPage(browser, errors, `zone ${zone}`);
  try {
    const url = `${origin}/?zone=${zone}&stress=1&perf=1&seed=1&screen=play`;
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('canvas', { timeout: 30000 });
    try {
      await page.waitForFunction(
        (frames) => window.__perf !== undefined && window.__perf.frames >= frames,
        SETTLE_FRAMES,
        { timeout: 60000 },
      );
    } catch {
      throw new Error('window.__perf did not appear. Is this the dev server (not a production build)?');
    }
    // Stress spawns the zone's wisps and skeletons on the first playing frame; give them time to land.
    await page.waitForTimeout(SETTLE_SECONDS * 1000);
    // A wall clock frame counter next to the game's own: the game clamps a long frame to 0.1 s, so a
    // stall or a throttled window would hide inside `fpsAvg`. `wallFps` is real frames per real second.
    await page.evaluate(() => {
      const wall = { frames: 0, start: performance.now(), last: performance.now(), longest: 0, running: true };
      window.__wall = wall;
      const tick = (now) => {
        if (!wall.running) return;
        wall.frames += 1;
        if (now - wall.last > wall.longest) wall.longest = now - wall.last;
        wall.last = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      window.__perf.reset();
    });
    await page.waitForTimeout(seconds * 1000);
    const main = await page.evaluate(() => {
      const wall = window.__wall;
      wall.running = false;
      const elapsed = (performance.now() - wall.start) / 1000;
      const gl = document.createElement('canvas').getContext('webgl2');
      const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return {
        gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown',
        frames: window.__perf.frames,
        fpsAvg: window.__perf.fpsAvg,
        fpsMin: window.__perf.fpsMin,
        wallFps: wall.frames / elapsed,
        longestMs: wall.longest,
        visible: document.visibilityState,
        drawCallsMax: window.__perf.drawCallsMax,
        drawCallsAvg: window.__perf.drawCallsAvg,
        wisps: window.__wisps ? window.__wisps.count : -1,
        skeletons: window.__skeletons ? window.__skeletons.activeCount : -1,
      };
    });
    // Requirement 19.6: draw calls with 1 wisp and with 5 wisps at the same pose (the rest of the zone as is).
    const draws = {};
    for (const n of [1, 5]) {
      await page.evaluate((count) => {
        window.__wisps.show(count);
        window.__perf.reset();
      }, n);
      await page.waitForTimeout(WISP_SETTLE_SECONDS * 1000);
      draws[n] = await page.evaluate(() => ({ max: window.__perf.drawCallsMax, avg: window.__perf.drawCallsAvg }));
    }
    return { ...main, wisp1Max: draws[1].max, wisp5Max: draws[5].max, wisp1Avg: draws[1].avg, wisp5Avg: draws[5].avg };
  } finally {
    await context.close().catch(() => {});
  }
}

/**
 * Sums the transfer size of everything fetched up to the title ready mark. Returns
 * `{ missingMark: true }` when the page never sets the mark.
 */
async function measureFirstLoad(browser, errors) {
  const { context, page } = await newPage(browser, errors, 'first load');
  try {
    await page.goto(`${loadOrigin}/`, { waitUntil: 'load', timeout: 60000 });
    try {
      await page.waitForFunction((name) => performance.getEntriesByName(name, 'mark').length > 0, MARK, {
        timeout: 60000,
      });
    } catch {
      return { missingMark: true };
    }
    return await page.evaluate((name) => {
      const markTime = performance.getEntriesByName(name, 'mark')[0].startTime;
      let bytes = 0;
      let files = 0;
      let unmeasured = 0;
      const count = (entry) => {
        files += 1;
        bytes += entry.transferSize;
        // 0 with a body: cached, or a cross origin file without Timing-Allow-Origin. Its size is unknown.
        if (entry.transferSize === 0 && entry.decodedBodySize > 0) unmeasured += 1;
      };
      for (const nav of performance.getEntriesByType('navigation')) count(nav);
      for (const entry of performance.getEntriesByType('resource')) {
        if (entry.responseEnd <= markTime) count(entry);
      }
      return { missingMark: false, bytes, files, unmeasured, markMs: markTime };
    }, MARK);
  } finally {
    await context.close().catch(() => {});
  }
}

/** Fixed width table row. */
function row(cells, widths) {
  return cells.map((cell, i) => String(cell).padEnd(widths[i])).join('  ');
}

async function main() {
  try {
    const response = await fetch(`${origin}/`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    console.error(`FAIL: cannot reach ${origin} (${error instanceof Error ? error.message : String(error)}).`);
    console.error('Start the dev server first: npm run dev --workspace apps/hollowmere -- --port ' + port);
    process.exit(1);
  }

  // A Vite dev server answers /@vite/client. A production build or `vite preview` answers with the index page.
  let loadIsDevServer = false;
  try {
    const client = await fetch(`${loadOrigin}/@vite/client`);
    loadIsDevServer = client.ok && (client.headers.get('content-type') ?? '').includes('javascript');
  } catch {
    loadIsDevServer = false;
  }

  const failures = [];
  const errors = [];
  let browser;
  const results = [];
  let load = null;
  try {
    const launchOptions = process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: 'chrome' };
    browser = await chromium.launch({ ...launchOptions, headless: false, args: CHROME_ARGS });
    console.log(`Chrome (headed, GPU) at 1920 x 1080 against ${origin}, ${seconds} s per zone`);

    for (const zone of zones) {
      console.log(`Zone ${zone}: recording...`);
      try {
        let measured = await measureZone(browser, zone, errors);
        // Chrome throttles a window that is hidden or still opening to 1 frame per second. That says nothing
        // about the game, so record the zone once more before reporting it.
        if (measured.longestMs >= THROTTLED_FRAME_MS) {
          console.log(`Zone ${zone}: the window was throttled (${Math.round(measured.longestMs)} ms frame), recording again...`);
          measured = await measureZone(browser, zone, errors);
        }
        results.push({ zone, ...measured });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push(`zone ${zone} could not be measured: ${message}`);
      }
    }

    console.log('First load: loading the title...');
    try {
      load = await measureFirstLoad(browser, errors);
    } catch (error) {
      failures.push(`first load could not be measured: ${error instanceof Error ? error.message : String(error)}`);
    }
  } catch (error) {
    failures.push(`Chrome could not run: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }

  const widths = [4, 8, 8, 8, 10, 10, 10, 8, 10];
  console.log('');
  if (results.length > 0) console.log(`WebGL renderer: ${results[0].gpu}`);
  console.log(
    row(['Zone', 'fpsAvg', 'wallFps', 'fpsMin', 'longest', 'drawMax', 'drawAvg', 'wisps', 'skeletons'], widths),
  );
  for (const r of results) {
    console.log(
      row(
        [
          r.zone,
          r.fpsAvg.toFixed(1),
          r.wallFps.toFixed(1),
          r.fpsMin.toFixed(1),
          `${r.longestMs.toFixed(0)} ms`,
          r.drawCallsMax,
          r.drawCallsAvg.toFixed(1),
          r.wisps,
          r.skeletons,
        ],
        widths,
      ),
    );
    if (r.fpsAvg < FPS_MIN) failures.push(`zone ${r.zone}: fpsAvg ${r.fpsAvg.toFixed(1)} is below ${FPS_MIN} (req 19.1)`);
    if (r.visible !== 'visible') {
      failures.push(`zone ${r.zone}: the page was "${r.visible}", so Chrome throttled it. Keep the window in front and rerun.`);
    }
    if (r.wallFps < FPS_MIN) {
      failures.push(`zone ${r.zone}: wall clock fps ${r.wallFps.toFixed(1)} is below ${FPS_MIN} (req 19.1)`);
    }
    if (r.drawCallsMax >= DRAW_CALLS_CEILING) {
      failures.push(`zone ${r.zone}: drawCallsMax ${r.drawCallsMax} reaches ${DRAW_CALLS_CEILING} (req 19.2)`);
    }
    if (r.frames === 0) failures.push(`zone ${r.zone}: no frames were recorded`);
  }

  console.log('');
  console.log('Wisp draw calls, 1 wisp vs 5 wisps (req 19.6, at most +' + WISP_DRAW_CALL_GROWTH + '):');
  for (const r of results) {
    const growth = r.wisp5Max - r.wisp1Max;
    console.log(`  zone ${r.zone}: max ${r.wisp1Max} -> ${r.wisp5Max} (+${growth}), avg ${r.wisp1Avg.toFixed(1)} -> ${r.wisp5Avg.toFixed(1)}`);
    if (growth > WISP_DRAW_CALL_GROWTH) {
      failures.push(`zone ${r.zone}: 5 wisps draw ${growth} more calls than 1 wisp, over ${WISP_DRAW_CALL_GROWTH} (req 19.6)`);
    }
  }

  console.log('');
  if (load === null) {
    console.log('First load: not measured');
  } else if (load.missingMark) {
    const message = `performance mark "${MARK}" was not set within 60 s, so the first load cannot be measured (req 19.3). The game sets it when the title is ready (task 27.2).`;
    console.log(`First load: ${message}`);
    failures.push(message);
  } else {
    console.log(
      `First load: ${mb(load.bytes)} MB in ${load.files} files up to ${MARK} (${Math.round(load.markMs)} ms), ceiling ${mb(FIRST_LOAD_CEILING_BYTES)} MB`,
    );
    if (load.unmeasured > 0) {
      console.log(`  note: ${load.unmeasured} files reported transferSize 0 (cached or cross origin), so the total may be low`);
    }
    if (load.bytes >= FIRST_LOAD_CEILING_BYTES) {
      if (loadIsDevServer) {
        // The dev server sends every source module unbundled, so its total is not what a player downloads.
        console.log(
          '  note: this is the dev server, which serves unbundled modules. Not counted as a failure. Measure the production build:',
        );
        console.log(
          '        npm run build --workspace apps/hollowmere, then vite preview in the app folder, then pass --load-url=<preview origin>',
        );
      } else {
        failures.push(`first load ${mb(load.bytes)} MB reaches ${mb(FIRST_LOAD_CEILING_BYTES)} MB (req 19.3)`);
      }
    }
  }

  if (errors.length > 0) {
    console.log('');
    console.log(`Page errors (${errors.length}):`);
    for (const message of errors.slice(0, 10)) console.log(`  ${message}`);
  }

  console.log('');
  for (const message of failures) console.error(`FAIL: ${message}`);
  console.log(failures.length > 0 ? 'perf FAILED' : 'perf passed');
  process.exit(failures.length > 0 ? 1 : 0);
}

await main();
