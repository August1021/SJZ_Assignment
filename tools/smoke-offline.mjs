#!/usr/bin/env node
/**
 * M1 offline runtime smoke.
 *
 * Opens the single-file build via file://, boots the base, clicks "开始行动",
 * checks the in-raid HUD + debug snapshot, proves keyboard movement works, opens
 * and closes the inventory modal (and observes pause/resume), and asserts zero
 * console/page errors and zero external requests.
 *
 * Browser selection mirrors playwright.config.ts: local macOS Chrome for dev,
 * bundled Chromium on CI (PLAYWRIGHT_CHROMIUM installed by workflow).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_HTML = path.join(ROOT, 'dist', 'game.html');
const ARTIFACT_DIR = path.join(ROOT, 'tools', '.artifacts');
const forceBundled = process.argv.includes('--bundled') || process.env.SJZ_PW_BUNDLED === '1';
const hasChrome = process.platform === 'darwin' && existsSync('/Applications/Google Chrome.app');
const isCI = Boolean(process.env.CI) && process.env.CI !== 'false';
const channel = !forceBundled && !isCI && hasChrome ? 'chrome' : undefined;

const failures = [];
function check(condition, message) {
  if (condition) console.log(`  PASS  ${message}`);
  else {
    console.error(`  FAIL  ${message}`);
    failures.push(message);
  }
}

if (!existsSync(DIST_HTML)) {
  console.error(`[smoke] ${DIST_HTML} missing; run npm run build first.`);
  process.exit(1);
}
mkdirSync(ARTIFACT_DIR, { recursive: true });
const htmlBytes = statSync(DIST_HTML).size;
const htmlHash = createHash('sha256').update(readFileSync(DIST_HTML)).digest('hex');
const url = `${pathToFileURL(DIST_HTML).href}?test=1`;

console.log(`[smoke] file:// ${url}`);
console.log(`[smoke] dist/game.html: ${htmlBytes} bytes sha256=${htmlHash}`);
console.log(
  `[smoke] browser: ${channel === 'chrome' ? "channel:'chrome'" : 'Playwright bundled chromium'}`,
);

const browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const consoleMessages = [];
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
const requests = [];
page.on('console', (message) => {
  consoleMessages.push({ type: message.type(), text: message.text() });
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(error.message));
page.on('request', (request) => requests.push(request.url()));
page.on('requestfailed', (request) =>
  failedRequests.push(`${request.url()} :: ${request.failure()?.errorText ?? 'failed'}`),
);

let stateBase = null;
let stateRaid = null;
let stateAfterMove = null;
let stateInventory = null;
let stateAfterClose = null;

try {
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  await page.waitForFunction(() => document.documentElement.dataset.sjzReady === 'true', null, {
    timeout: 25_000,
  });
  await page.waitForSelector('[data-testid="base-screen"]', { timeout: 10_000 });
  await page.waitForTimeout(350);

  stateBase = await page.evaluate(() => window.__SJZ_DEBUG__?.getState() ?? null);
  console.log(
    '[smoke] base:',
    JSON.stringify({ screen: stateBase?.screen, money: stateBase?.save?.money }),
  );
  check(stateBase?.screen === 'base', 'boots into base screen');
  check(stateBase?.save?.stash?.items?.length > 0, 'default save is usable (stash has gear)');
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'm1-base.png') });

  await page.locator('[data-testid="start-raid"]').click();
  await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'raid', null, {
    timeout: 8_000,
  });
  await page.waitForSelector('[data-testid="hud-root"]', { timeout: 5_000 });
  await page.waitForTimeout(700);
  stateRaid = await page.evaluate(() => window.__SJZ_DEBUG__?.getState() ?? null);
  console.log(
    '[smoke] raid:',
    JSON.stringify({
      screen: stateRaid?.screen,
      status: stateRaid?.sim?.status,
      hp: stateRaid?.sim?.player?.hp,
      pos: [stateRaid?.sim?.player?.x, stateRaid?.sim?.player?.y],
      weapon: stateRaid?.sim?.player?.weaponName,
    }),
  );
  check(stateRaid?.screen === 'raid', 'clicking Start enters raid');
  check(stateRaid?.sim?.status === 'running', 'simulation is running');
  check(stateRaid?.sim?.player?.hp === 100, 'player starts at full HP');
  check(stateRaid?.sim?.player?.weaponName === '铆钉手枪', 'default pistol is equipped');
  check((await page.locator('[data-testid="hud-root"]').count()) === 1, 'HUD root is visible');
  check((await page.locator('canvas').count()) === 1, 'Phaser canvas is mounted');
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'm1-raid.png') });

  // WASD input must move the simulation player and update the tutorial flag.
  const beforeX = stateRaid?.sim?.player?.x ?? 0;
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(650);
  await page.keyboard.up('KeyD');
  stateAfterMove = await page.evaluate(() => window.__SJZ_DEBUG__?.getState() ?? null);
  console.log(
    '[smoke] moved:',
    JSON.stringify({
      fromX: beforeX,
      toX: stateAfterMove?.sim?.player?.x,
      tutorial: stateAfterMove?.sim?.tutorial,
    }),
  );
  check((stateAfterMove?.sim?.player?.x ?? 0) > beforeX + 20, 'D key moves the player');
  check(stateAfterMove?.sim?.tutorial?.moved === true, 'tutorial moved flag sets');

  // Tab opens the inventory and pauses; closing resumes.
  await page.keyboard.press('Tab');
  await page.waitForSelector('[data-testid="inventory-modal"]', {
    state: 'visible',
    timeout: 5_000,
  });
  stateInventory = await page.evaluate(() => window.__SJZ_DEBUG__?.getState() ?? null);
  console.log(
    '[smoke] inventory:',
    JSON.stringify({
      open: stateInventory?.inventoryOpen,
      paused: stateInventory?.sim?.paused,
    }),
  );
  check(stateInventory?.inventoryOpen === true, 'Tab opens inventory');
  check(stateInventory?.sim?.paused === true, 'inventory pauses simulation');
  check(
    (await page.locator('[data-testid="inv-backpack-grid"]').count()) === 1,
    'backpack grid is rendered',
  );
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'm1-inventory.png') });
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => window.__SJZ_DEBUG__.getState().inventoryOpen === false, null, {
    timeout: 5_000,
  });
  stateAfterClose = await page.evaluate(() => window.__SJZ_DEBUG__?.getState() ?? null);
  check(stateAfterClose?.sim?.paused === false, 'closing inventory resumes simulation');

  const externalRequests = requests.filter(
    (r) => !r.startsWith('file:') && !r.startsWith('data:') && !r.startsWith('blob:'),
  );
  console.log(`[smoke] requests (${requests.length}):`, JSON.stringify(requests));
  check(externalRequests.length === 0, `zero http(s)/ws requests (${externalRequests.length})`);
  check(failedRequests.length === 0, `zero failed requests (${failedRequests.length})`);
  check(consoleErrors.length === 0, `zero console.error (${consoleErrors.length})`);
  check(pageErrors.length === 0, `zero uncaught page errors (${pageErrors.length})`);
  check(consoleMessages.length <= 5, `console output quiet (${consoleMessages.length})`);
  if (consoleMessages.length > 0)
    console.log('[smoke] console:', JSON.stringify(consoleMessages.slice(0, 10)));
} catch (error) {
  failures.push(`smoke exception: ${error instanceof Error ? error.message : String(error)}`);
  console.error('[smoke] exception:', error);
  try {
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'm1-smoke-failure.png') });
  } catch {
    // ignore screenshot failure
  }
} finally {
  await browser.close();
}

const summary = {
  ok: failures.length === 0,
  url,
  htmlBytes,
  htmlSha256: htmlHash,
  browser: channel === 'chrome' ? 'chrome' : 'chromium',
  requests,
  consoleMessages: consoleMessages.length,
  consoleErrors,
  pageErrors,
  failedRequests,
  failures,
  screenshots: ['m1-base.png', 'm1-raid.png', 'm1-inventory.png'],
};
writeFileSync(
  path.join(ARTIFACT_DIR, 'smoke-summary.json'),
  `${JSON.stringify(summary, null, 2)}\n`,
);
if (failures.length > 0) {
  console.error(`\n[smoke] FAILED (${failures.length}): ${failures.join(' | ')}`);
  process.exit(1);
}
console.log(
  '\n[smoke] PASS — base → raid → HUD → movement → inventory pause; 0 external requests / errors.',
);
