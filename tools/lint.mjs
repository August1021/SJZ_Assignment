#!/usr/bin/env node
/** Run oxlint on first-party TS sources. Type checking is handled separately by `tsc --noEmit`. */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(
  root,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'oxlint.cmd' : 'oxlint',
);
if (!existsSync(bin)) {
  console.error('[lint] oxlint is not installed. Run npm ci first.');
  process.exit(1);
}

const result = spawnSync(bin, ['src', 'tests', 'e2e'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
if (result.error !== undefined) {
  console.error('[lint] failed to launch oxlint:', result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
