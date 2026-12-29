/** Lightweight stacked toast notifications (pointer-events: none). */

import type { ToastKind } from '../app/types';
import { el } from './dom';

interface ToastEntry {
  node: HTMLElement;
  timer: number;
}

const MAX_TOASTS = 5;

export class Toasts {
  readonly root: HTMLElement;
  private readonly entries: ToastEntry[] = [];

  constructor(parent: HTMLElement) {
    this.root = el('div', { class: 'toast-root', testid: 'toast-root' });
    this.root.setAttribute('aria-live', 'polite');
    parent.appendChild(this.root);
  }

  show(text: string, kind: ToastKind = 'info', ttlMs = 2400): void {
    const node = el(
      'div',
      {
        class: `toast toast-${kind}`,
        testid: 'toast',
        dataset: { kind },
        attrs: { role: 'status' },
      },
      el('span', { class: 'toast-dot', attrs: { 'aria-hidden': 'true' } }),
      el('span', { class: 'toast-text', text }),
    );
    this.root.appendChild(node);
    const entry: ToastEntry = {
      node,
      timer: window.setTimeout(() => {
        this.remove(entry);
      }, ttlMs),
    };
    this.entries.push(entry);
    while (this.entries.length > MAX_TOASTS) {
      const oldest = this.entries[0];
      if (oldest === undefined) break;
      this.remove(oldest);
    }
  }

  clear(): void {
    for (const entry of this.entries.slice()) this.remove(entry);
  }

  private remove(entry: ToastEntry): void {
    const index = this.entries.indexOf(entry);
    if (index < 0) return;
    this.entries.splice(index, 1);
    window.clearTimeout(entry.timer);
    entry.node.remove();
  }
}
