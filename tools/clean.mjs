#!/usr/bin/env node
/** Remove generated artefacts; never touches source files or node_modules. */
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const targets = process.argv.slice(2);
const allowed = new Set([
  'dist',
  'coverage',
  'playwright-report',
  'test-results',
  'blob-report',
  'tools/.artifacts',
]);
if (targets.length === 0) {
  console.error(
    'Usage: node tools/clean.mjs <dist|coverage|playwright-report|test-results|blob-report|tools/.artifacts> [...]',
  );
  process.exit(1);
}
for (const target of targets) {
  if (!allowed.has(target)) {
    console.error(`[clean] refusing unknown or unsafe target: ${target}`);
    process.exit(1);
  }
  const abs = path.resolve(root, target);
  if (!abs.startsWith(`${root}${path.sep}`)) {
    console.error(`[clean] refusing path outside repository: ${abs}`);
    process.exit(1);
  }
  if (existsSync(abs)) {
    rmSync(abs, { recursive: true, force: true });
    console.log(`[clean] removed ${target}`);
  }
}
