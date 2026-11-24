/**
 * Full level run for the MUST checkpoint (task 28). Dev server only: it answers through `window.__game.answer(true)`.
 *
 *   npm run dev --workspace apps/hollowmere -- --port 5199     (in another terminal)
 *   npm run level-run --workspace apps/hollowmere -- --browser=chrome
 *   npm run level-run --workspace apps/hollowmere -- --browser=firefox
 *
 * It opens a headed window at 1920x1080, clicks Play, answers every question right as soon as the game accepts
 * an answer, and prints when each zone started, when the victory banner and the results showed, and every page
 * error or console error. The run time it prints is the time the game itself imposes (bursts, zone fades,
 * banner), with zero time for reading, aiming and walking, so it is a floor for requirement 12.8 and not the
 * run time of a player. Screenshots go to `.shots/28-<browser>-*.png`.
 *
 * Options (flags or environment):
 *   --browser=chrome|firefox   PLAY_BROWSER   default chrome (the installed Chrome, with the GPU)
 *   --port=5199                PLAY_PORT      dev server port
 *   --url=<origin>             PLAY_URL       full origin instead of http://localhost:<port>
 *   --timeout=600              PLAY_TIMEOUT   seconds before the run gives up
 */
import { chromium, firefox } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

function option(name, envName, fallback) {
  const prefix = `--${name}=`;
  const flag = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  if (flag !== undefined) return flag.slice(prefix.length);
  return process.env[envName] ?? fallback;
}

const browserName = option('browser', 'PLAY_BROWSER', 'chrome');
const port = option('port', 'PLAY_PORT', '5199');
const origin = option('url', 'PLAY_URL', `http://localhost:${port}`).replace(/\/+$/, '');
const timeoutSeconds = Number(option('timeout', 'PLAY_TIMEOUT', '600'));
const shotsDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.shots');

if (!['chrome', 'firefox'].includes(browserName) || !(timeoutSeconds > 0)) {
  console.error('FAIL: bad options. --browser is chrome or firefox, --timeout a positive number.');
  process.exit(1);
}

const CHROME_ARGS = [
  '--ignore-gpu-blocklist',
  '--window-size=1920,1180',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
];

const errors = [];

async function launch() {
  if (browserName === 'firefox') return firefox.launch({ headless: false });
  try {
    return await chromium.launch({ channel: 'chrome', headless: false, args: CHROME_ARGS });
  } catch {
    return chromium.launch({ headless: false, args: CHROME_ARGS });
  }
}

async function shot(page, name) {
  await page.screenshot({ path: join(shotsDir, `28-${browserName}-${name}.png`) });
}

async function main() {
  const browser = await launch();
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.bringToFront();
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  try {
    await page.goto(`${origin}/?seed=1`, { waitUntil: 'load', timeout: 60000 });
    await page.getByRole('button', { name: 'Play' }).waitFor({ timeout: 60000 });
    await page.waitForFunction(() => window.__game !== undefined, undefined, { timeout: 60000 });
    const gpu = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
    });
    console.log(`${browserName} at 1920 x 1080 against ${origin}, renderer: ${gpu}`);
    await shot(page, 'title');

    const start = Date.now();
    await page.getByRole('button', { name: 'Play' }).click();
    const marks = [];
    let lastZone = '';
    let victoryShot = false;
    let lastLog = -1;
    for (;;) {
      const seconds = (Date.now() - start) / 1000;
      if (seconds > timeoutSeconds) throw new Error(`no results after ${timeoutSeconds} s`);
      const state = await page.evaluate(() => {
        const text = document.body.innerText;
        const zone = document.querySelector('[aria-label="Orders"] h2');
        return {
          results: /Play again/i.test(text),
          victory: /VICTORY/.test(text),
          paused: /Restart level/.test(text) && /Resume/.test(text),
          zone: zone ? zone.textContent.trim() : '',
        };
      });
      if (state.zone !== '' && state.zone !== lastZone) {
        lastZone = state.zone;
        marks.push([state.zone, seconds]);
        await shot(page, `zone-${marks.length}`);
      }
      if (state.victory && !victoryShot) {
        victoryShot = true;
        marks.push(['Victory banner', seconds]);
        await shot(page, 'victory');
      }
      if (state.results) {
        marks.push(['Results', seconds]);
        await page.waitForTimeout(1500);
        await shot(page, 'results');
        break;
      }
      if (Math.floor(seconds) % 15 === 0 && Math.floor(seconds) !== lastLog) {
        lastLog = Math.floor(seconds);
        const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 160));
        console.log(`  [${seconds.toFixed(0)} s] ${text}`);
      }
      if (state.paused) {
        // A window that loses focus pauses the game (requirement 4.3); Escape on the pause menu resumes.
        await page.bringToFront();
        await page.keyboard.press('Escape');
      }
      await page.evaluate(() => window.__game.answer(true));
      await page.waitForTimeout(100);
    }
    console.log('Zone / event                 seconds from Play');
    for (const [name, at] of marks) console.log(`${name.padEnd(28)} ${at.toFixed(1)}`);
  } finally {
    await browser.close().catch(() => {});
  }
}

try {
  await main();
} catch (error) {
  console.error(`FAIL: ${error instanceof Error ? error.message : String(error)}`);
  errors.push('run did not finish');
}
console.log(errors.length === 0 ? 'Console and page errors: 0' : `Console and page errors: ${errors.length}`);
for (const message of errors) console.log(`  ${message}`);
process.exit(errors.length === 0 ? 0 : 1);
