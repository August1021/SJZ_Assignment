import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const isCI = Boolean(process.env.CI) && process.env.CI !== 'false';
const forceBundled = process.env.SJZ_PW_BUNDLED === '1';
const hasLocalChrome =
  process.platform === 'darwin' && existsSync('/Applications/Google Chrome.app');

/**
 * Browser channel selection:
 * - PLAYWRIGHT_CHANNEL set → explicit channel (e.g. 'chrome', 'msedge', '' for bundled).
 * - SJZ_PW_BUNDLED=1 or CI → Playwright bundled Chromium (CI installs it via `playwright install chromium`).
 * - Local macOS with Google Chrome installed → channel 'chrome' (no browser download needed).
 */
const explicitChannel = process.env.PLAYWRIGHT_CHANNEL;
const channel =
  explicitChannel !== undefined
    ? explicitChannel || undefined
    : !forceBundled && !isCI && hasLocalChrome
      ? 'chrome'
      : undefined;

export default defineConfig({
  testDir: path.join(rootDir, 'e2e'),
  outputDir: path.join(rootDir, 'test-results'),
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: isCI,
  reporter: [['list']],
  use: {
    headless: true,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    ...(channel !== undefined ? { channel } : {}),
  },
  projects: [
    {
      name: channel === 'chrome' ? 'chrome-file-offline' : 'chromium-file-offline',
    },
  ],
});
