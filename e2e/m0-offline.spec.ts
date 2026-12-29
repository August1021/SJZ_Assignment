import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distHtmlPath = path.join(rootDir, 'dist', 'game.html');
const distFileUrl = pathToFileURL(distHtmlPath).href;
const artifactDir = path.join(rootDir, 'tools', '.artifacts');
const evidenceDir = path.join(rootDir, 'docs', 'evidence', 'm0');

interface RuntimeMonitor {
  consoleErrors: string[];
  pageErrors: string[];
  requests: string[];
  failedRequests: string[];
  webSockets: string[];
  externalRequests(): string[];
  assertClean(): void;
}

function isAllowedOfflineUrl(url: string): boolean {
  return (
    url.startsWith('file:') ||
    url.startsWith('data:') ||
    url.startsWith('blob:') ||
    url.startsWith('about:')
  );
}

function attachRuntimeMonitor(page: Page): RuntimeMonitor {
  const monitor: RuntimeMonitor = {
    consoleErrors: [],
    pageErrors: [],
    requests: [],
    failedRequests: [],
    webSockets: [],
    externalRequests() {
      return monitor.requests.filter((url) => !isAllowedOfflineUrl(url));
    },
    assertClean() {
      expect(monitor.externalRequests(), '0 external http(s)/ws/other network requests').toEqual(
        [],
      );
      expect(monitor.webSockets, '0 WebSocket connections').toEqual([]);
      expect(monitor.failedRequests, '0 failed network requests').toEqual([]);
      expect(monitor.consoleErrors, '0 console.error messages').toEqual([]);
      expect(monitor.pageErrors, '0 uncaught page errors').toEqual([]);
    },
  };

  page.on('console', (message) => {
    if (message.type() === 'error') monitor.consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => monitor.pageErrors.push(error.message));
  page.on('request', (request) => monitor.requests.push(request.url()));
  page.on('requestfailed', (request) => {
    monitor.failedRequests.push(`${request.url()} :: ${request.failure()?.errorText ?? 'failed'}`);
  });
  page.on('websocket', (ws) => monitor.webSockets.push(ws.url()));

  return monitor;
}

async function openOfflineGame(page: Page, monitor: RuntimeMonitor): Promise<void> {
  const response = await page.goto(distFileUrl, { waitUntil: 'load' });
  expect(response === null || response.status() === 0 || response.ok()).toBe(true);

  await expect(page.locator('html')).toHaveAttribute('data-sjz-ready', 'true', { timeout: 25_000 });
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.waitForFunction(() => window.__SJZ_M0__?.snapshot().ready === true);
  // Allow first rendered frames to settle.
  await page.waitForTimeout(400);
  monitor.assertClean();
}

async function readProbeSnapshot(page: Page) {
  return page.evaluate(() => {
    const probe = window.__SJZ_M0__;
    if (probe === undefined) throw new Error('window.__SJZ_M0__ probe is missing');
    return probe.snapshot();
  });
}

test.describe('M0 offline single-file delivery', () => {
  test('file:// boots to a visible non-blank 960x640 canvas with 0 external links and 0 errors', async ({
    page,
  }) => {
    const monitor = attachRuntimeMonitor(page);
    await openOfflineGame(page, monitor);

    await expect(page).toHaveTitle(/SJZ/);

    const canvasMetrics = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      if (canvas === null) return null;
      const rect = canvas.getBoundingClientRect();
      const externalTags = Array.from(
        document.querySelectorAll('[src], [href], link[rel="stylesheet"]'),
      )
        .map((el) => el.getAttribute('src') ?? el.getAttribute('href') ?? '')
        .filter((value) => /^(https?:)?\/\//i.test(value));
      const inlineScripts = document.querySelectorAll('script:not([src])').length;
      const externalScripts = document.querySelectorAll('script[src]').length;
      const externalResources = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .filter((name) => !/^(file|data|blob):/i.test(name));

      return {
        width: canvas.width,
        height: canvas.height,
        cssWidth: rect.width,
        cssHeight: rect.height,
        externalTags,
        inlineScripts,
        externalScripts,
        externalResources,
      };
    });

    expect(canvasMetrics).not.toBeNull();
    expect(canvasMetrics?.width).toBe(960);
    expect(canvasMetrics?.height).toBe(640);
    expect(canvasMetrics?.cssWidth).toBeGreaterThan(0);
    expect(canvasMetrics?.cssHeight).toBeGreaterThan(0);
    expect(canvasMetrics?.externalTags).toEqual([]);
    expect(canvasMetrics?.externalScripts).toBe(0);
    expect(canvasMetrics?.inlineScripts).toBeGreaterThan(0);
    expect(canvasMetrics?.externalResources).toEqual([]);

    const snapshot = await readProbeSnapshot(page);
    expect(snapshot).toMatchObject({
      ready: true,
      scene: 'M0Block',
      tileSize: 32,
      cols: 30,
      rows: 20,
      player: {
        col: snapshot.start.col,
        row: snapshot.start.row,
        steps: 0,
        moving: false,
        lastDirection: null,
      },
    });

    mkdirSync(artifactDir, { recursive: true });
    mkdirSync(evidenceDir, { recursive: true });
    const screenshotPath = path.join(artifactDir, 'm0-e2e.png');
    const pngBuffer = await page.screenshot({ path: screenshotPath });
    // Non-trivial PNG size guards against an all-black / blank boot frame.
    expect(pngBuffer.byteLength).toBeGreaterThan(30_000);

    // Verify non-blank canvas pixels directly from the rendered frame screenshot.
    const canvasShot = await page.locator('canvas').first().screenshot();
    expect(canvasShot.byteLength).toBeGreaterThan(15_000);

    copyFileSync(screenshotPath, path.join(evidenceDir, 'm0-e2e.png'));

    monitor.assertClean();
  });

  test('ArrowRight moves the player one grid cell and R resets position/steps', async ({
    page,
  }) => {
    const monitor = attachRuntimeMonitor(page);
    await openOfflineGame(page, monitor);

    const before = await readProbeSnapshot(page);
    expect(before.player.steps).toBe(0);

    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(
      (expectedCol) => {
        const snap = window.__SJZ_M0__?.snapshot();
        return (
          snap !== undefined &&
          snap.player.col === expectedCol &&
          snap.player.steps === 1 &&
          snap.player.moving === false
        );
      },
      before.player.col + 1,
      { timeout: 5_000 },
    );

    const afterMove = await readProbeSnapshot(page);
    expect(afterMove.player.col).toBe(before.player.col + 1);
    expect(afterMove.player.row).toBe(before.player.row);
    expect(afterMove.player.steps).toBe(1);
    expect(afterMove.player.lastDirection).toBe('right');
    expect(afterMove.player.moving).toBe(false);
    expect(afterMove.player.x).toBe(before.player.x + 32);
    expect(afterMove.player.y).toBe(before.player.y);

    mkdirSync(artifactDir, { recursive: true });
    await page.screenshot({ path: path.join(artifactDir, 'm0-e2e-moved.png') });

    await page.keyboard.press('r');
    await page.waitForFunction(
      (start) => {
        const snap = window.__SJZ_M0__?.snapshot();
        return (
          snap !== undefined &&
          snap.player.col === start.col &&
          snap.player.row === start.row &&
          snap.player.steps === 0 &&
          snap.player.moving === false
        );
      },
      before.start,
      { timeout: 5_000 },
    );

    const afterReset = await readProbeSnapshot(page);
    expect(afterReset.player).toMatchObject({
      col: before.start.col,
      row: before.start.row,
      x: before.player.x,
      y: before.player.y,
      steps: 0,
      lastDirection: null,
      moving: false,
    });

    monitor.assertClean();
  });
});
