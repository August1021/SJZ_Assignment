#!/usr/bin/env node
/**
 * Offline E2E runner for dist/game.html via Playwright Test.
 *
 * - Ensures dist/game.html exists (runs `npm run build` once if missing; never loops because build
 *   does not invoke e2e). Pass `--no-build` to skip auto-build and fail fast instead.
 * - Invokes node_modules/@playwright/test/cli.js directly via process.execPath (no npx network lookup).
 * - Forwards CLI args and exit status / signals faithfully.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distHtml = path.join(root, 'dist', 'game.html');
const playwrightCli = path.join(root, 'node_modules', '@playwright', 'test', 'cli.js');

const rawArgs = process.argv.slice(2);
const skipBuild = rawArgs.includes('--no-build');
const forwardArgs = rawArgs.filter((arg) => arg !== '--no-build');

if (!existsSync(playwrightCli)) {
  console.error('[e2e] Playwright CLI not found. Run npm ci first.');
  process.exit(1);
}

if (!existsSync(distHtml)) {
  if (skipBuild) {
    console.error('[e2e] dist/game.html is missing. Run npm run build first (or omit --no-build).');
    process.exit(1);
  }
  console.log('[e2e] dist/game.html missing — running npm run build once...');
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const buildResult = spawnSync(npmBin, ['run', 'build'], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  if (buildResult.error !== undefined) {
    console.error('[e2e] failed to launch npm run build:', buildResult.error.message);
    process.exit(1);
  }
  if (buildResult.status !== 0) {
    console.error(`[e2e] npm run build failed with exit code ${buildResult.status}`);
    process.exit(buildResult.status ?? 1);
  }
}

console.log(`[e2e] target: file://${distHtml}`);

const testRun = spawnSync(process.execPath, [playwrightCli, 'test', ...forwardArgs], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});

if (testRun.error !== undefined) {
  console.error('[e2e] failed to launch Playwright:', testRun.error.message);
  process.exit(1);
}

if (testRun.signal !== null) {
  process.kill(process.pid, testRun.signal);
}
process.exit(testRun.status ?? 1);
