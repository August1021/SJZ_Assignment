#!/usr/bin/env node
/**
 * M0 离线运行时冒烟：用真实浏览器通过 file:// 打开 dist/game.html，
 * 断言 canvas 启动、零 console error、零 http(s)/ws 网络请求、键盘输入改变玩家位置。
 *
 * 浏览器选择：本机 macOS 有 Chrome → channel:'chrome'（不下载）；CI / 无 Chrome → 已安装的 Playwright Chromium。
 * 用法：node tools/smoke-offline.mjs [--screenshot <path>] [--bundled]
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_HTML = path.join(ROOT, 'dist', 'game.html');
const ARTIFACT_DIR = path.join(ROOT, 'tools', '.artifacts');

function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  const next = index >= 0 ? process.argv[index + 1] : undefined;
  return next !== undefined && !next.startsWith('--') ? next : fallback;
}

const screenshotPath = path.resolve(
  argValue('--screenshot', path.join(ARTIFACT_DIR, 'm0-smoke.png')),
);
const movedScreenshotPath = screenshotPath.replace(/\.png$/i, '-moved.png');
const forceBundled = process.argv.includes('--bundled') || process.env.SJZ_PW_BUNDLED === '1';
const hasChrome = process.platform === 'darwin' && existsSync('/Applications/Google Chrome.app');
const channel = !forceBundled && !process.env.CI && hasChrome ? 'chrome' : undefined;

const failures = [];
function check(condition, message) {
  if (condition) {
    console.log(`  PASS  ${message}`);
  } else {
    console.error(`  FAIL  ${message}`);
    failures.push(message);
  }
}

if (!existsSync(DIST_HTML)) {
  console.error(`[smoke] 找不到 ${DIST_HTML}，请先执行 npm run build`);
  process.exit(1);
}

mkdirSync(path.dirname(screenshotPath), { recursive: true });
const htmlBytes = statSync(DIST_HTML).size;
const htmlHash = createHash('sha256').update(readFileSync(DIST_HTML)).digest('hex');
const url = pathToFileURL(DIST_HTML).href;

console.log(`[smoke] file:// ${url}`);
console.log(`[smoke] dist/game.html: ${htmlBytes} bytes  sha256=${htmlHash}`);
console.log(
  `[smoke] browser: ${channel === 'chrome' ? "channel:'chrome'" : 'Playwright bundled chromium'}`,
);

const browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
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

let snapshotBefore = null;
let snapshotAfter = null;
let snapshotReset = null;
let canvasInfo = null;

try {
  const response = await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  check(
    response === null || response.status() === 0 || response.ok(),
    'file:// 页面加载（无 HTTP 状态依赖）',
  );

  await page.waitForFunction(() => document.documentElement.dataset.sjzReady === 'true', null, {
    timeout: 25_000,
  });
  await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 10_000 });
  // 等两帧，让第一帧画面渲染出来
  await page.waitForTimeout(400);

  canvasInfo = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    if (canvas === null) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      width: canvas.width,
      height: canvas.height,
      cssWidth: Math.round(rect.width),
      cssHeight: Math.round(rect.height),
      ready: document.documentElement.dataset.sjzReady === 'true',
      title: document.title,
      bootStatusVisible:
        document.getElementById('boot-status') !== null
          ? getComputedStyle(document.getElementById('boot-status')).visibility !== 'hidden'
          : false,
    };
  });
  console.log('[smoke] canvas:', JSON.stringify(canvasInfo));
  check(canvasInfo !== null, 'canvas 已挂载');
  check(canvasInfo?.width === 960 && canvasInfo?.height === 640, 'canvas 逻辑分辨率 960×640');
  check(
    canvasInfo?.cssWidth > 0 && canvasInfo?.cssHeight > 0,
    'canvas 在视口内可见（CSS 尺寸 > 0）',
  );
  check(canvasInfo?.ready === true, 'html[data-sjz-ready="true"] 已置位');
  check(canvasInfo?.bootStatusVisible === false, '启动遮罩已隐藏');

  snapshotBefore = await page.evaluate(() => window.__SJZ_M0__?.snapshot() ?? null);
  console.log('[smoke] snapshot(before):', JSON.stringify(snapshotBefore));
  check(snapshotBefore?.ready === true, 'window.__SJZ_M0__.snapshot().ready === true');
  check(
    snapshotBefore?.player.col === 14 && snapshotBefore?.player.row === 10,
    '玩家出生于 (14,10)',
  );
  check(snapshotBefore?.player.steps === 0, '初始步数 0');

  const screenshot = await page.screenshot({ path: screenshotPath });
  writeFileSync(screenshotPath, screenshot);
  check(
    screenshot.length > 30_000,
    `启动画面截图非空（${screenshot.length} bytes → ${path.relative(ROOT, screenshotPath)}）`,
  );

  // 键盘输入：→ 走一格到 (15,10)「土路」
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(
    () => {
      const snap = window.__SJZ_M0__?.snapshot();
      return (
        snap !== undefined &&
        snap.player.steps === 1 &&
        snap.player.col === 15 &&
        snap.player.row === 10 &&
        snap.player.moving === false
      );
    },
    null,
    { timeout: 5000 },
  );
  snapshotAfter = await page.evaluate(() => window.__SJZ_M0__?.snapshot() ?? null);
  console.log('[smoke] snapshot(after →):', JSON.stringify(snapshotAfter));
  check(
    snapshotAfter?.player.col === 15 && snapshotAfter?.player.row === 10,
    '按 → 后玩家移动到 (15,10)',
  );
  check(snapshotAfter?.player.steps === 1, '步数 +1');
  check(snapshotAfter?.player.lastDirection === 'right', 'lastDirection === right');
  check(
    snapshotAfter?.player.x === 496 && snapshotAfter?.player.y === 336,
    '位移完成后像素坐标为 (496,336)［(15,10) 格中心］',
  );
  await page.waitForTimeout(200);
  const movedScreenshot = await page.screenshot({ path: movedScreenshotPath });
  check(movedScreenshot.length > 30_000, `移动后截图非空（${movedScreenshot.length} bytes）`);

  // WASD 也生效：A 向左回 (14,10)
  await page.keyboard.press('a');
  await page.waitForFunction(
    () => {
      const snap = window.__SJZ_M0__?.snapshot();
      return (
        snap !== undefined &&
        snap.player.steps === 2 &&
        snap.player.col === 14 &&
        snap.player.moving === false
      );
    },
    null,
    { timeout: 5000 },
  );
  check(true, '按 A 键回退到 (14,10) 生效（WASD 映射有效）');
  const afterA = await page.evaluate(() => window.__SJZ_M0__?.snapshot() ?? null);
  check(afterA?.player.x === 464 && afterA?.player.y === 336, 'A 移动完成后像素坐标回到 (464,336)');

  // R 复位
  await page.keyboard.press('r');
  await page.waitForFunction(
    () => {
      const snap = window.__SJZ_M0__?.snapshot();
      return (
        snap !== undefined &&
        snap.player.steps === 0 &&
        snap.player.col === 14 &&
        snap.player.row === 10 &&
        snap.player.moving === false
      );
    },
    null,
    { timeout: 5000 },
  );
  snapshotReset = await page.evaluate(() => window.__SJZ_M0__?.snapshot() ?? null);
  console.log('[smoke] snapshot(reset R):', JSON.stringify(snapshotReset));
  check(snapshotReset?.player.steps === 0, '按 R 复位到 (14,10)，步数归零');

  await page.waitForTimeout(300);

  const externalRequests = requests.filter((requestUrl) => {
    if (
      requestUrl.startsWith('file:') ||
      requestUrl.startsWith('data:') ||
      requestUrl.startsWith('blob:')
    )
      return false;
    return true;
  });
  console.log(`[smoke] requests (${requests.length}):`, JSON.stringify(requests));
  check(
    externalRequests.length === 0,
    `0 个 http(s)/ws 外部请求（实际 ${externalRequests.length}）`,
  );
  check(failedRequests.length === 0, `0 个失败请求（实际 ${failedRequests.length}）`);
  check(consoleErrors.length === 0, `0 条 console.error（实际 ${consoleErrors.length}）`);
  check(pageErrors.length === 0, `0 个未捕获页面异常（实际 ${pageErrors.length}）`);
  console.log(
    `[smoke] console messages: ${consoleMessages.length}`,
    JSON.stringify(consoleMessages.slice(0, 20)),
  );

  if (consoleErrors.length > 0) console.error('[smoke] consoleErrors:', consoleErrors);
  if (pageErrors.length > 0) console.error('[smoke] pageErrors:', pageErrors);
  if (failedRequests.length > 0) console.error('[smoke] failedRequests:', failedRequests);
} catch (error) {
  failures.push(`smoke 异常：${error instanceof Error ? error.message : String(error)}`);
  console.error('[smoke] exception:', error);
  try {
    await page.screenshot({ path: screenshotPath.replace(/\.png$/i, '-failure.png') });
  } catch {
    // 截图失败不掩盖原始错误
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
  screenshot: path.relative(ROOT, screenshotPath),
  movedScreenshot: path.relative(ROOT, movedScreenshotPath),
  requests,
  consoleMessages: consoleMessages.length,
  consoleErrors,
  pageErrors,
  failedRequests,
  failures,
};
writeFileSync(
  path.join(ARTIFACT_DIR, 'smoke-summary.json'),
  `${JSON.stringify(summary, null, 2)}\n`,
);

if (failures.length > 0) {
  console.error(`\n[smoke] FAILED (${failures.length}): ${failures.join(' | ')}`);
  process.exit(1);
}
console.log('\n[smoke] PASS — file:// 离线打开、画面可见、输入生效、0 外链、0 console error。');
