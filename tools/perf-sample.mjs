#!/usr/bin/env node
/**
 * v1.0.0 local performance sample.
 *
 * Runs the same file:// build in the local Chrome channel (headless by default),
 * enters a real raid, moves, turns and fires for ~8 seconds, and records rAF
 * frame intervals from the page. Headless numbers are a smoke-level budget
 * sample, not a substitute for a GPU-backed interactive profile.
 *
 * Output: JSON to stdout (or --out <path>), with p50/p95/p99/mean/long frames.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'dist', 'game.html');
const outArg = process.argv.indexOf('--out');
const OUT = outArg >= 0 ? path.resolve(process.argv[outArg + 1] ?? '') : null;
const hasChrome = process.platform === 'darwin' && existsSync('/Applications/Google Chrome.app');
const isCI = Boolean(process.env.CI) && process.env.CI !== 'false';
const channel = !isCI && hasChrome ? 'chrome' : undefined;
const durationMs = 8000;

if (!existsSync(HTML)) {
  console.error('[perf] dist/game.html missing; run npm run build first');
  process.exit(1);
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

const browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(e.message));

let result;
try {
  await page.goto(`${pathToFileURL(HTML).href}?test=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.sjzReady === 'true', null, {
    timeout: 25_000,
  });
  await page.locator('[data-testid="start-raid"]').click();
  await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'raid');
  await page.waitForTimeout(500);

  await page.evaluate((duration) => {
    const deltas = [];
    window.__perfSamples = deltas;
    window.__perfDone = false;
    let last = performance.now();
    const start = last;
    const loop = (t) => {
      deltas.push(t - last);
      last = t;
      if (t - start >= duration) {
        window.__perfDone = true;
        return;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, durationMs);

  // Simple input activity: hold D, then fire while rotating the aim.
  await page.keyboard.down('KeyD');
  await page.mouse.move(820, 420);
  await page.mouse.down();
  await page.waitForTimeout(3500);
  await page.mouse.move(900, 460, { steps: 12 });
  await page.keyboard.up('KeyD');
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(3500);
  await page.keyboard.up('KeyA');
  await page.mouse.up();
  await page.waitForFunction(() => window.__perfDone === true, null, {
    timeout: durationMs + 5000,
  });
  await page.waitForTimeout(200);

  const samples = await page.evaluate(() => window.__perfSamples);
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = samples.reduce((a, b) => a + b, 0);
  const state = await page.evaluate(() => window.__SJZ_DEBUG__?.getState() ?? null);
  result = {
    ok: errors.length === 0,
    timestamp: new Date().toISOString(),
    environment: {
      headless: true,
      browser: channel === 'chrome' ? 'local Google Chrome channel' : 'Playwright Chromium',
      viewport: '1440x1000',
      platform: process.platform,
      arch: process.arch,
      node: process.version,
    },
    build: {
      bytes: statSync(HTML).size,
      sha256: createHash('sha256').update(readFileSync(HTML)).digest('hex'),
    },
    durationMs,
    frames: samples.length,
    fpsMean: samples.length / (durationMs / 1000),
    frameMs: {
      mean: Number((sum / samples.length).toFixed(2)),
      p50: Number(percentile(sorted, 50).toFixed(2)),
      p95: Number(percentile(sorted, 95).toFixed(2)),
      p99: Number(percentile(sorted, 99).toFixed(2)),
      max: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
    },
    longFrames: {
      over25ms: samples.filter((x) => x > 25).length,
      over33ms: samples.filter((x) => x > 33.4).length,
      over50ms: samples.filter((x) => x > 50).length,
    },
    sim: {
      screen: state?.screen,
      status: state?.sim?.status,
      kills: state?.sim?.kills,
      hp: state?.sim?.player?.hp,
      pos: state?.sim?.player
        ? [Math.round(state.sim.player.x), Math.round(state.sim.player.y)]
        : null,
    },
    consoleErrors: errors,
  };
} catch (error) {
  result = {
    ok: false,
    error: error instanceof Error ? error.message : String(error),
    consoleErrors: errors,
  };
} finally {
  await browser.close();
}

const text = `${JSON.stringify(result, null, 2)}\n`;
if (OUT) {
  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, text);
}
process.stdout.write(text);
if (!result.ok) process.exit(1);
