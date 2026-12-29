/** Tiny typed DOM helpers — no framework, no external dependencies. */

import type { ItemQuality } from '../core/types';

export type Child = Node | string | number | null | undefined | false | readonly Child[];

export interface ElOptions {
  class?: string;
  text?: string;
  title?: string;
  testid?: string;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  style?: Record<string, string>;
  dataset?: Record<string, string>;
  on?: Record<string, (event: Event) => void>;
}

/**
 * Create an element. `text` is always assigned via textContent (never innerHTML),
 * so every dynamic string (item names, save data, etc.) is safely escaped.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: ElOptions = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.class !== undefined) node.className = options.class;
  if (options.text !== undefined) node.textContent = options.text;
  if (options.title !== undefined) node.title = options.title;
  if (options.testid !== undefined) node.setAttribute('data-testid', options.testid);
  if (options.attrs !== undefined) {
    for (const [name, value] of Object.entries(options.attrs)) {
      if (value === false || value === null || value === undefined) continue;
      node.setAttribute(name, value === true ? '' : String(value));
    }
  }
  if (options.style !== undefined) {
    for (const [name, value] of Object.entries(options.style)) {
      node.style.setProperty(name, value);
    }
  }
  if (options.dataset !== undefined) {
    for (const [name, value] of Object.entries(options.dataset)) {
      node.dataset[name] = value;
    }
  }
  if (options.on !== undefined) {
    for (const [name, handler] of Object.entries(options.on)) {
      node.addEventListener(name, handler);
    }
  }
  append(node, ...children);
  return node;
}

/** Append children, flattening arrays and skipping empty values. */
export function append(parent: Node, ...children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) {
      append(parent, ...child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

export function clear(node: Element): void {
  while (node.firstChild !== null) node.removeChild(node.firstChild);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Format integer money as `¥1,240`. */
export function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `¥${safe.toLocaleString('en-US')}`;
}

/** `mm:ss` clock; `round` = 'ceil' is used for the countdown, 'floor' for elapsed. */
export function formatClock(ms: number, round: 'ceil' | 'floor' = 'floor'): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalSec = round === 'ceil' ? Math.ceil(safe / 1000) : Math.floor(safe / 1000);
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/** World pixels → rough metres (32px = 1m grid). */
export function formatMetres(px: number): string {
  return `${Math.max(0, Math.round(px / 32))}m`;
}

export function qualityLevel(quality: ItemQuality): number {
  switch (quality) {
    case 'white':
      return 1;
    case 'green':
      return 2;
    case 'blue':
      return 3;
    case 'purple':
      return 4;
    case 'gold':
      return 5;
  }
}

export function qualityPips(quality: ItemQuality): string {
  return '●'.repeat(qualityLevel(quality));
}

/** Short quality name used in compact badges (matches data/items QUALITY_LABELS). */
export function qualityName(quality: ItemQuality): string {
  switch (quality) {
    case 'white':
      return '普通';
    case 'green':
      return '优良';
    case 'blue':
      return '稀有';
    case 'purple':
      return '史诗';
    case 'gold':
      return '传说';
  }
}

export function blurActiveElement(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();
}
