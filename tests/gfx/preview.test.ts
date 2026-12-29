import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { generatePreviewArtifacts } from '../../src/art/build-previews.ts';
import { buildContactSheet } from '../../src/art/contactSheet.ts';
import { buildMockScene, buildMockScenePreview } from '../../src/art/mockScene.ts';
import { encodePng } from '../../src/art/png.ts';
import { PixelBuffer } from '../../src/gfx/pixelBuffer.ts';

interface DecodedPng {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

/** Minimal decoder for the filter-0 RGBA8 PNGs produced by src/art/png.ts. */
function decodeSimplePng(bytes: Uint8Array): DecodedPng {
  const buf = Buffer.from(bytes);
  expect(Array.from(buf.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      expect(data[8]).toBe(8); // bit depth 8
      expect(data[9]).toBe(6); // colour type RGBA
    } else if (type === 'IDAT') {
      idat.push(Buffer.from(data));
    }
    offset += 12 + length;
  }

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    expect(raw[rowStart]).toBe(0); // filter type None
    rgba.set(raw.subarray(rowStart + 1, rowStart + 1 + stride), y * stride);
  }
  return { width, height, rgba };
}

describe('offline PNG previews', () => {
  it('encodePng produces valid, deterministic PNG bytes that round-trip pixels', () => {
    const buf = new PixelBuffer(4, 3);
    buf.fill('wall');
    buf.set(1, 2, 'cyan');
    buf.clearPixel(3, 0);

    const first = encodePng(buf);
    const second = encodePng(buf);
    expect(first).toEqual(second);

    const decoded = decodeSimplePng(first);
    expect(decoded.width).toBe(4);
    expect(decoded.height).toBe(3);
    expect(Array.from(decoded.rgba)).toEqual(Array.from(buf.data));
  });

  it('builds the contact sheet and mock scene at documented sizes', () => {
    const sheet = buildContactSheet();
    expect(sheet.width).toBe(1402);
    expect(sheet.height).toBe(1971);
    expect(sheet.countVisiblePixels()).toBe(sheet.width * sheet.height);

    const mock1x = buildMockScene();
    expect(mock1x.width).toBe(768);
    expect(mock1x.height).toBe(480);
    const mock2x = buildMockScenePreview();
    expect(mock2x.width).toBe(1536);
    expect(mock2x.height).toBe(960);
    expect(Array.from(mock2x.data)).toEqual(Array.from(mock1x.scaled(2).data));
  });

  it('keeps checked-in preview PNGs pixel-identical to fresh generator output', () => {
    // Compare decoded pixels (not compressed bytes) so Node/zlib versions cannot
    // cause false failures in CI while still catching stale previews.
    const fresh = generatePreviewArtifacts();
    for (const [name, bytes] of fresh) {
      const onDisk = decodeSimplePng(readFileSync(`src/art/preview/${name}`));
      const regenerated = decodeSimplePng(bytes);
      expect(onDisk.width, name).toBe(regenerated.width);
      expect(onDisk.height, name).toBe(regenerated.height);
      expect(Buffer.compare(Buffer.from(onDisk.rgba), Buffer.from(regenerated.rgba)), name).toBe(0);
    }
  });
});
