#!/usr/bin/env node
/**
 * v1.0.0 cross-browser file:// smoke (Firefox + WebKit, Playwright browsers).
 *
 * Requires `npx playwright install firefox webkit` and PLAYWRIGHT_BROWSERS_PATH
 * pointing at those browsers. Runs the same real single-file game through a
 * full short loop: base → raid → movement → inventory pause → 8s extraction →
 * result → reload persistence. Writes screenshots + JSON under
 * `docs/evidence/release/` (or --out-dir).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { firefox, webkit } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'dist', 'game.html');
const OUT_DIR = path.join(ROOT, 'docs', 'evidence', 'release');
mkdirSync(OUT_DIR, { recursive: true });
if (!existsSync(HTML)) throw new Error('dist/game.html missing; run npm run build first');

const htmlBytes = statSync(HTML).size;
const htmlHash = createHash('sha256').update(readFileSync(HTML)).digest('hex');
const engines = [
  ['firefox', firefox],
  ['webkit', webkit],
];
const results = [];
let failed = false;

for (const [name, engine] of engines) {
  const result = {
    browser: name,
    ok: false,
    steps: [],
    consoleErrors: [],
    pageErrors: [],
    requests: [],
    failures: [],
  };
  let browser;
  try {
    browser = await engine.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') result.consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => result.pageErrors.push(e.message));
    page.on('request', (req) => result.requests.push(req.url()));
    page.on('requestfailed', (req) =>
      result.failures.push(`requestfailed ${req.url()}: ${req.failure()?.errorText ?? '?'}`),
    );

    const url = `${pathToFileURL(HTML).href}?test=1`;
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
    await page.waitForFunction(() => document.documentElement.dataset.sjzReady === 'true', null, {
      timeout: 30_000,
    });
    await page.waitForSelector('[data-testid="base-screen"]', { timeout: 10_000 });
    result.steps.push('boot:base');

    await page.locator('[data-testid="start-raid"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'raid', null, {
      timeout: 10_000,
    });
    await page.waitForSelector('[data-testid="hud-root"]', { timeout: 5_000 });
    await page.waitForTimeout(500);
    const before = await page.evaluate(() => {
      const s = window.__SJZ_DEBUG__?.getState();
      return { x: s?.sim?.player?.x ?? 0, title: document.title };
    });
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(700);
    await page.keyboard.up('KeyD');
    const after = await page.evaluate(() => window.__SJZ_DEBUG__?.getState()?.sim?.player?.x ?? 0);
    if (!(after > before.x + 20)) result.failures.push(`movement failed: ${before.x} -> ${after}`);
    else result.steps.push('raid:hud+move');
    await page.screenshot({ path: path.join(OUT_DIR, `browser-${name}-raid.png`) });

    await page.keyboard.press('Tab');
    await page.waitForSelector('[data-testid="inventory-modal"]', { state: 'visible' });
    const inv = await page.evaluate(() => window.__SJZ_DEBUG__?.getState());
    if (inv?.inventoryOpen !== true || inv?.sim?.paused !== true) {
      result.failures.push('Tab did not pause/open inventory');
    } else result.steps.push('inventory:open+pause');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => window.__SJZ_DEBUG__?.getState().inventoryOpen === false);

    const active = await page.evaluate(() => {
      const all = window.__SJZ_DEBUG__?.getActiveExtracts() ?? [];
      return all.find((e) => e.active) ?? null;
    });
    if (active === null) result.failures.push('no active extract');
    else {
      await page.evaluate(({ x, y }) => window.__SJZ_DEBUG__?.teleport(x, y), {
        x: active.x,
        y: active.y,
      });
      await page.waitForTimeout(200);
      const started = await page.evaluate(() => window.__SJZ_DEBUG__?.startExtract() ?? false);
      if (!started) result.failures.push('startExtract returned false');
      else result.steps.push('extract:channeling');
      await page.waitForFunction(
        () => document.documentElement.dataset.sjzScreen === 'result',
        null,
        {
          timeout: 16_000,
        },
      );
      await page.waitForTimeout(250);
      const title = await page.locator('[data-testid="result-title"]').innerText();
      if (!title.includes('撤离成功')) result.failures.push(`unexpected result title: ${title}`);
      else result.steps.push('result:extracted');
    }

    await page.locator('[data-testid="result-base"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'base', null, {
      timeout: 10_000,
    });
    const beforeReload = await page.evaluate(() => window.__SJZ_DEBUG__?.getState().save.stats);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.sjzReady === 'true', null, {
      timeout: 30_000,
    });
    await page.waitForSelector('[data-testid="base-screen"]');
    const afterReload = await page.evaluate(() => window.__SJZ_DEBUG__?.getState().save.stats);
    if ((afterReload?.extracts ?? 0) < 1)
      result.failures.push('extracts did not persist after reload');
    else result.steps.push('persistence:reload');
    result.stats = { beforeReload, afterReload };
    await page.screenshot({ path: path.join(OUT_DIR, `browser-${name}-base-after-reload.png`) });

    const external = result.requests.filter(
      (u) => !u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:'),
    );
    if (external.length > 0) result.failures.push(`external requests: ${external.join(', ')}`);
    if (result.consoleErrors.length > 0)
      result.failures.push(`console errors: ${result.consoleErrors.length}`);
    if (result.pageErrors.length > 0)
      result.failures.push(`page errors: ${result.pageErrors.length}`);
    result.ok = result.failures.length === 0;
  } catch (error) {
    result.failures.push(`exception: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    try {
      await browser?.close();
    } catch {
      // ignore
    }
  }
  if (!result.ok) failed = true;
  results.push(result);
  console.log(
    `[cross-browser] ${name}: ${result.ok ? 'PASS' : 'FAIL'} (${result.steps.join(' → ')})`,
  );
  for (const f of result.failures) console.log(`  FAIL ${f}`);
}

const report = {
  timestamp: new Date().toISOString(),
  build: { bytes: htmlBytes, sha256: htmlHash },
  results,
};
writeFileSync(path.join(OUT_DIR, 'cross-browser.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(
  `[cross-browser] report → ${path.relative(ROOT, path.join(OUT_DIR, 'cross-browser.json'))}`,
);
if (failed) process.exit(1);
