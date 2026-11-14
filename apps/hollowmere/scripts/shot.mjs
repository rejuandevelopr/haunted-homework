#!/usr/bin/env node
/**
 * Dev helper for look reviews: renders the running dev server in headless Chrome
 * (software WebGL) and saves a 1920 x 1080 PNG. Console messages go to stderr.
 *
 * Usage (from /apps/hollowmere, with `npm run dev -- --port 5199` running):
 *   node scripts/shot.mjs <out.png> [query] [port]
 *   query example: "cam=0,1.6,18,0,0"  (x, y, z, yaw degrees, pitch degrees; dev builds only)
 * Set CHROME_PATH if Chrome is not in the default Windows location.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const [out = 'shot.png', query = '', port = '5199'] = process.argv.slice(2);
mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
const chrome = process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const url = `http://localhost:${port}/${query ? `?${query}` : ''}`;
execFileSync(
  chrome,
  [
    '--headless=new',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--hide-scrollbars',
    '--window-size=1920,1080',
    '--virtual-time-budget=20000',
    '--enable-logging=stderr',
    '--v=0',
    `--screenshot=${path.resolve(out)}`,
    url,
  ],
  { stdio: 'inherit', timeout: 180000 },
);
console.log(`Saved ${path.resolve(out)} from ${url}`);
