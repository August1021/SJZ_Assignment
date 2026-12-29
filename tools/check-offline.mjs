#!/usr/bin/env node
/**
 * Static offline-delivery guard for dist/game.html.
 *
 * Runtime network isolation is asserted by smoke/E2E via request interception; this script catches
 * accidental external tags/imports before anyone opens a browser. Phaser's own source contains
 * documentation URLs as string literals, so raw "https://" matching would be a false positive.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'dist', 'game.html');
if (!existsSync(file)) {
  console.error('[offline] dist/game.html is missing. Run npm run build first.');
  process.exit(1);
}
const html = readFileSync(file, 'utf8');
const problems = [];

// Active resource-loading attributes only. Inline data: resources are allowed.
const externalTagChecks = [
  /<script\b[^>]*\bsrc\s*=\s*(?:"|')(?:https?:)?\/\//gi,
  /<link\b[^>]*\bhref\s*=\s*(?:"|')(?:https?:)?\/\//gi,
  /<img\b[^>]*\bsrc\s*=\s*(?:"|')(?:https?:)?\/\//gi,
  /<iframe\b[^>]*\bsrc\s*=\s*(?:"|')(?:https?:)?\/\//gi,
  /<audio\b[^>]*\bsrc\s*=\s*(?:"|')(?:https?:)?\/\//gi,
  /<video\b[^>]*\bsrc\s*=\s*(?:"|')(?:https?:)?\/\//gi,
  /@import\s+(?:url\()?\s*["']?(?:https?:)?\/\//gi,
  /url\(\s*["']?(?:https?:)?\/\//gi,
];
for (const pattern of externalTagChecks) {
  const matches = html.match(pattern);
  if (matches !== null && matches.length > 0) {
    problems.push(
      `external resource reference matched ${pattern}: ${matches.slice(0, 3).join(', ')}`,
    );
  }
}

// Phaser creates its <canvas> at runtime, so the static mount point is the reliable marker.
if (!/\bid=["']game["']/.test(html)) problems.push('missing Phaser mount point id="game"');
if (!html.includes('data-sjz-ready')) problems.push('missing SJZ boot marker in output');
if (html.length < 100_000) problems.push(`output unexpectedly small (${html.length} chars)`);

const bytes = statSync(file).size;
console.log(`[offline] dist/game.html: ${bytes} bytes`);
console.log(`[offline] inline script tags: ${(html.match(/<script\b/gi) ?? []).length}`);
if (problems.length > 0) {
  console.error('[offline] FAILED:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log('[offline] PASS — no external tag/import references detected.');
