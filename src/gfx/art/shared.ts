/**
 * Shared pixel primitives for the SJZ block-art kit.
 *
 * House rules encoded here:
 *  - everything is axis-aligned and snapped to whole pixels (square, blocky look)
 *  - light comes from the top-left: bright faces up/left, shadow faces down/right
 *  - silhouettes are traced with a 1px `abyss` outline
 *  - no anti-aliasing; opaque pixels are always an exact palette colour
 */

import type { PixelBuffer } from '../pixelBuffer.ts';
import type { PaletteName } from '../palette.ts';

export interface BlockOptions {
  /** Highlight used on the top + left inner edges. */
  readonly hi?: PaletteName | null;
  /** Shadow used on the bottom + right inner edges. */
  readonly lo?: PaletteName | null;
  /** Outer 1px outline; defaults to `abyss`. Pass null for an outline-less block. */
  readonly outline?: PaletteName | null;
}

/**
 * Draw a hard-edged beveled block: 1px outline, flat face, top-left highlight and
 * bottom-right shadow. This is the main "voxel face" building block of the kit.
 */
export function drawBlock(
  buf: PixelBuffer,
  x: number,
  y: number,
  w: number,
  h: number,
  face: PaletteName,
  options: BlockOptions = {},
): void {
  if (w <= 0 || h <= 0) return;
  if (w < 3 || h < 3) {
    buf.fillRect(x, y, w, h, face);
    return;
  }
  const outline = options.outline === undefined ? 'abyss' : options.outline;
  if (outline !== null) {
    buf.fillRect(x, y, w, h, outline);
  }
  const ix = x + 1;
  const iy = y + 1;
  const iw = w - 2;
  const ih = h - 2;
  buf.fillRect(ix, iy, iw, ih, face);
  if (options.hi != null) {
    buf.hline(ix, iy, iw, options.hi);
    buf.vline(ix, iy, ih, options.hi);
  }
  if (options.lo != null) {
    buf.hline(ix, iy + ih - 1, iw, options.lo);
    buf.vline(ix + iw - 1, iy, ih, options.lo);
  }
}

/** Soft contact shadow painted on the transparent background (alpha only). */
export function drawShadow(
  buf: PixelBuffer,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  alpha = 0.42,
): void {
  buf.fillEllipse(cx, cy, rx, ry, 'abyss', alpha);
}

/** Solid 1px inner border helper for larger custom shapes. */
export function innerFrame(
  buf: PixelBuffer,
  x: number,
  y: number,
  w: number,
  h: number,
  color: PaletteName,
): void {
  if (w <= 0 || h <= 0) return;
  buf.hline(x, y, w, color);
  buf.hline(x, y + h - 1, w, color);
  buf.vline(x, y, h, color);
  buf.vline(x + w - 1, y, h, color);
}

/**
 * Cut the four corner pixels of a filled rectangle from a block outline, giving a
 * chunky "plus" silhouette that reads as a bevelled cube corner at 32px.
 * Only corners that currently match the outline colour are cleared.
 */
export function clipCorners(buf: PixelBuffer, x: number, y: number, w: number, h: number): void {
  buf.clearPixel(x, y);
  buf.clearPixel(x + w - 1, y);
  buf.clearPixel(x, y + h - 1);
  buf.clearPixel(x + w - 1, y + h - 1);
}

/** Small deterministic scatter helper used for pebbles, leaf flecks and noise. */
export function scatter(
  buf: PixelBuffer,
  rng: { int(min: number, max: number): number; chance(p: number): boolean },
  count: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  colors: readonly PaletteName[],
): void {
  for (let i = 0; i < count; i += 1) {
    const x = rng.int(x0, x1);
    const y = rng.int(y0, y1);
    const color = colors[rng.int(0, colors.length - 1)];
    if (color !== undefined) buf.set(x, y, color);
  }
}

/** Add a subtle 1px directional rim to a tile: light top/left, dark bottom/right. */
export function tileRim(buf: PixelBuffer, hi: PaletteName, lo: PaletteName, alpha = 1): void {
  const { width: w, height: h } = buf;
  // Dashed highlight: a solid 100% bright frame reads as a grid; broken segments
  // feel like chipped block edges while still telling the eye "this is one tile".
  for (let x = 1; x < w - 2; x += 4) buf.set(x, 0, hi, alpha);
  for (let y = 2; y < h - 2; y += 5) buf.set(0, y, hi, alpha);
  buf.hline(0, h - 1, w, lo, alpha);
  buf.vline(w - 1, 1, h - 1, lo, alpha);
}
