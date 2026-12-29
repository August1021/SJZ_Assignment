/**
 * Tiny dependency-free RGBA raster used by every block-art generator.
 *
 * The raster is deliberately dumb: direct pixel writes, a handful of aliased
 * primitives, no anti-aliasing. That keeps every texture crisp on the 32px grid
 * and lets the whole art module run in Node (for tests and PNG previews) without
 * a browser, a canvas or Phaser.
 */

import { rgbOf, type PaletteName } from './palette.ts';

export type Point = readonly [x: number, y: number];

export interface PixelRgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

const CHANNELS = 4;

export class PixelBuffer {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;

  constructor(width: number, height: number) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new RangeError(`PixelBuffer needs positive integer size, got ${width}x${height}`);
    }
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * CHANNELS);
  }

  private index(x: number, y: number): number {
    return (y * this.width + x) * CHANNELS;
  }

  /** True when (x, y) lies inside the raster. */
  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  /** Read a pixel; out-of-bounds pixels are transparent. */
  get(x: number, y: number): PixelRgba {
    if (!this.inBounds(x, y)) {
      return { r: 0, g: 0, b: 0, a: 0 };
    }
    const i = this.index(x, y);
    return {
      r: this.data[i] ?? 0,
      g: this.data[i + 1] ?? 0,
      b: this.data[i + 2] ?? 0,
      a: this.data[i + 3] ?? 0,
    };
  }

  /** Direct write (replaces the pixel). Alpha is an alpha multiplier in 0..1. */
  set(x: number, y: number, color: PaletteName, alpha = 1): this {
    if (!this.inBounds(x, y)) return this;
    const rgb = rgbOf(color);
    const i = this.index(x, y);
    this.data[i] = rgb.r;
    this.data[i + 1] = rgb.g;
    this.data[i + 2] = rgb.b;
    this.data[i + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    return this;
  }

  /** Clear a pixel to fully transparent. */
  clearPixel(x: number, y: number): this {
    if (!this.inBounds(x, y)) return this;
    const i = this.index(x, y);
    this.data[i] = 0;
    this.data[i + 1] = 0;
    this.data[i + 2] = 0;
    this.data[i + 3] = 0;
    return this;
  }

  /** Source-over blend of a palette colour over the existing pixel. */
  blend(x: number, y: number, color: PaletteName, alpha = 1): this {
    if (!this.inBounds(x, y)) return this;
    const srcA = Math.max(0, Math.min(1, alpha));
    if (srcA <= 0) return this;
    const rgb = rgbOf(color);
    const i = this.index(x, y);
    const dstA = (this.data[i + 3] ?? 0) / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return this;
    const keep = (dstA * (1 - srcA)) / outA;
    const take = srcA / outA;
    this.data[i] = Math.round((this.data[i] ?? 0) * keep + rgb.r * take);
    this.data[i + 1] = Math.round((this.data[i + 1] ?? 0) * keep + rgb.g * take);
    this.data[i + 2] = Math.round((this.data[i + 2] ?? 0) * keep + rgb.b * take);
    this.data[i + 3] = Math.round(outA * 255);
    return this;
  }

  /** Fill the whole raster with an opaque colour. */
  fill(color: PaletteName): this {
    return this.fillRect(0, 0, this.width, this.height, color);
  }

  /** Axis-aligned solid rectangle, clipped to the raster. */
  fillRect(x: number, y: number, w: number, h: number, color: PaletteName, alpha = 1): this {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.floor(x + w));
    const y1 = Math.min(this.height, Math.floor(y + h));
    for (let py = y0; py < y1; py += 1) {
      for (let px = x0; px < x1; px += 1) {
        this.set(px, py, color, alpha);
      }
    }
    return this;
  }

  /** Erase a rectangle to fully transparent (used to punch holes / handles). */
  clearRect(x: number, y: number, w: number, h: number): this {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.floor(x + w));
    const y1 = Math.min(this.height, Math.floor(y + h));
    for (let py = y0; py < y1; py += 1) {
      for (let px = x0; px < x1; px += 1) {
        const i = this.index(px, py);
        this.data[i] = 0;
        this.data[i + 1] = 0;
        this.data[i + 2] = 0;
        this.data[i + 3] = 0;
      }
    }
    return this;
  }

  /** 1px outline just inside the given rectangle. */
  strokeRect(x: number, y: number, w: number, h: number, color: PaletteName, alpha = 1): this {
    if (w <= 0 || h <= 0) return this;
    this.hline(x, y, w, color, alpha);
    this.hline(x, y + h - 1, w, color, alpha);
    this.vline(x, y, h, color, alpha);
    this.vline(x + w - 1, y, h, color, alpha);
    return this;
  }

  hline(x: number, y: number, length: number, color: PaletteName, alpha = 1): this {
    return this.fillRect(x, y, length, 1, color, alpha);
  }

  vline(x: number, y: number, length: number, color: PaletteName, alpha = 1): this {
    return this.fillRect(x, y, 1, length, color, alpha);
  }

  /** Filled axis-aligned ellipse (aliased; intended for chunky shadows and glows). */
  fillEllipse(cx: number, cy: number, rx: number, ry: number, color: PaletteName, alpha = 1): this {
    if (rx <= 0 || ry <= 0) return this;
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(this.width - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(this.height - 1, Math.ceil(cy + ry));
    for (let py = y0; py <= y1; py += 1) {
      for (let px = x0; px <= x1; px += 1) {
        const dx = (px + 0.5 - cx) / rx;
        const dy = (py + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) {
          this.set(px, py, color, alpha);
        }
      }
    }
    return this;
  }

  /** Aliased line (Bresenham). Coordinates may be in any order. */
  line(x0: number, y0: number, x1: number, y1: number, color: PaletteName, alpha = 1): this {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const tx = Math.round(x1);
    const ty = Math.round(y1);
    const dx = Math.abs(tx - x);
    const dy = -Math.abs(ty - y);
    const sx = x < tx ? 1 : -1;
    const sy = y < ty ? 1 : -1;
    let err = dx + dy;
    // Bounded loop: the longest possible line is width + height.
    for (let guard = 0; guard < this.width + this.height + 2; guard += 1) {
      this.set(x, y, color, alpha);
      if (x === tx && y === ty) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
    return this;
  }

  /** Scanline-filled polygon. Points are in raster pixel coordinates. */
  fillPolygon(points: readonly Point[], color: PaletteName, alpha = 1): this {
    if (points.length < 3) return this;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const point of points) {
      minY = Math.min(minY, point[1]);
      maxY = Math.max(maxY, point[1]);
    }
    const yStart = Math.max(0, Math.floor(minY));
    const yEnd = Math.min(this.height, Math.ceil(maxY));
    for (let y = yStart; y < yEnd; y += 1) {
      const scan = y + 0.5;
      const crossings: number[] = [];
      for (let i = 0; i < points.length; i += 1) {
        const a = points[i];
        const b = points[(i + 1) % points.length];
        if (a === undefined || b === undefined) continue;
        const [ax, ay] = a;
        const [bx, by] = b;
        if (ay === by) continue;
        if (scan >= Math.min(ay, by) && scan < Math.max(ay, by)) {
          crossings.push(ax + ((scan - ay) * (bx - ax)) / (by - ay));
        }
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const left = crossings[i];
        const right = crossings[i + 1];
        if (left === undefined || right === undefined) continue;
        const xa = Math.max(0, Math.ceil(left - 0.5));
        const xb = Math.min(this.width - 1, Math.floor(right - 0.5));
        for (let x = xa; x <= xb; x += 1) {
          this.set(x, y, color, alpha);
        }
      }
    }
    return this;
  }

  /** Copy another raster over this one, source-over, with an optional offset. */
  blit(source: PixelBuffer, dx = 0, dy = 0): this {
    for (let y = 0; y < source.height; y += 1) {
      const ty = y + dy;
      if (ty < 0 || ty >= this.height) continue;
      for (let x = 0; x < source.width; x += 1) {
        const tx = x + dx;
        if (tx < 0 || tx >= this.width) continue;
        const si = (y * source.width + x) * CHANNELS;
        const sa = (source.data[si + 3] ?? 0) / 255;
        if (sa <= 0) continue;
        const sr = source.data[si] ?? 0;
        const sg = source.data[si + 1] ?? 0;
        const sb = source.data[si + 2] ?? 0;
        if (sa >= 1) {
          const di = (ty * this.width + tx) * CHANNELS;
          this.data[di] = sr;
          this.data[di + 1] = sg;
          this.data[di + 2] = sb;
          this.data[di + 3] = 255;
        } else {
          const di = (ty * this.width + tx) * CHANNELS;
          const da = (this.data[di + 3] ?? 0) / 255;
          const outA = sa + da * (1 - sa);
          const keep = (da * (1 - sa)) / outA;
          const take = sa / outA;
          this.data[di] = Math.round((this.data[di] ?? 0) * keep + sr * take);
          this.data[di + 1] = Math.round((this.data[di + 1] ?? 0) * keep + sg * take);
          this.data[di + 2] = Math.round((this.data[di + 2] ?? 0) * keep + sb * take);
          this.data[di + 3] = Math.round(outA * 255);
        }
      }
    }
    return this;
  }

  /**
   * Nearest-neighbour integer upscale. Used by the PNG preview builder only.
   * Returns a new buffer so previews never mutate the catalog source art.
   */
  scaled(scale: number): PixelBuffer {
    if (!Number.isInteger(scale) || scale < 1) {
      throw new RangeError(`Scale must be a positive integer, got ${scale}`);
    }
    const out = new PixelBuffer(this.width * scale, this.height * scale);
    for (let y = 0; y < out.height; y += 1) {
      for (let x = 0; x < out.width; x += 1) {
        const si = (Math.floor(y / scale) * this.width + Math.floor(x / scale)) * CHANNELS;
        const di = (y * out.width + x) * CHANNELS;
        out.data[di] = this.data[si] ?? 0;
        out.data[di + 1] = this.data[si + 1] ?? 0;
        out.data[di + 2] = this.data[si + 2] ?? 0;
        out.data[di + 3] = this.data[si + 3] ?? 0;
      }
    }
    return out;
  }

  /** Alpha-aware pixel count (alpha > 0). Useful for "is this texture empty?" checks. */
  countVisiblePixels(): number {
    let count = 0;
    for (let i = 3; i < this.data.length; i += CHANNELS) {
      if ((this.data[i] ?? 0) > 0) count += 1;
    }
    return count;
  }

  /** Pixel count with a given palette colour as its RGB (ignores alpha). */
  countColor(color: PaletteName): number {
    const rgb = rgbOf(color);
    let count = 0;
    for (let i = 0; i < this.data.length; i += CHANNELS) {
      if (
        this.data[i] === rgb.r &&
        this.data[i + 1] === rgb.g &&
        this.data[i + 2] === rgb.b &&
        (this.data[i + 3] ?? 0) > 0
      ) {
        count += 1;
      }
    }
    return count;
  }
}
