/**
 * Offline preview builder for M0-02 (pure Node — no browser, no image library).
 *
 *   node src/art/build-previews.ts
 *
 * Writes into src/art/preview/:
 *   contact-sheet.png       all 90 textures, labelled, 2× nearest
 *   mock-scene.png          gameplay vignette, 1536×960 (2×)
 *   mock-scene@1x.png       same at native 768×480
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildContactSheet } from './contactSheet.ts';
import { buildMockScene, buildMockScenePreview } from './mockScene.ts';
import { encodePng } from './png.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PREVIEW_DIR = join(HERE, 'preview');

/** Generate every preview PNG as in-memory bytes (deterministic). */
export function generatePreviewArtifacts(): ReadonlyMap<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  out.set('contact-sheet.png', encodePng(buildContactSheet()));
  out.set('mock-scene.png', encodePng(buildMockScenePreview()));
  out.set('mock-scene@1x.png', encodePng(buildMockScene()));
  return out;
}

/** Write all preview files to src/art/preview/. Returns full paths. */
export function writePreviewArtifacts(dir: string = PREVIEW_DIR): readonly string[] {
  mkdirSync(dir, { recursive: true });
  const written: string[] = [];
  for (const [name, bytes] of generatePreviewArtifacts()) {
    const path = join(dir, name);
    writeFileSync(path, bytes);
    written.push(path);
  }
  return written;
}

const invokedPath = process.argv[1] === undefined ? '' : resolve(process.argv[1]);
if (invokedPath === fileURLToPath(import.meta.url)) {
  const files = writePreviewArtifacts();
  for (const file of files) {
    process.stdout.write(`preview written: ${file}\n`);
  }
}
