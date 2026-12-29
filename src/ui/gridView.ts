/**
 * Shared inventory grid renderer for the base stash and the in-raid
 * backpack / secure box / container panels.
 *
 * Uses native HTML5 drag & drop. Cells are computed from the real bounding box,
 * so it keeps working while the 960×640 stage is CSS-scaled.
 */

import type { GridState } from '../core/types';
import { itemFootprint, getItemDef, QUALITY_LABELS } from '../data/items';
import { el, qualityLevel, qualityPips, qualityName } from './dom';

export interface DragPayload {
  gridId: string;
  uid: string;
}

export interface GridViewSpec {
  gridId: string;
  grid: GridState;
  /** Cell edge in logical (960×640) pixels. */
  cell: number;
  testid: string;
  itemTestid: string;
  selectedUid?: string | null;
  /** When false the grid is display-only (no drag / click). Default true. */
  interactive?: boolean;
  /** Optional dimming for an unopened container. */
  dim?: boolean;
}

export interface GridViewHandlers {
  iconUrl: (iconKey: string) => string | null;
  getDrag: () => DragPayload | null;
  setDrag: (payload: DragPayload | null) => void;
  onSelect?: (gridId: string, uid: string) => void;
  onContext?: (gridId: string, uid: string) => void;
  onDrop?: (payload: DragPayload, gridId: string, x: number, y: number) => void;
}

function cellFromEvent(
  event: MouseEvent,
  gridEl: HTMLElement,
  grid: GridState,
): { x: number; y: number } {
  const rect = gridEl.getBoundingClientRect();
  const relX = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
  const relY = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0;
  const x = Math.min(grid.width - 1, Math.max(0, Math.floor(relX * grid.width)));
  const y = Math.min(grid.height - 1, Math.max(0, Math.floor(relY * grid.height)));
  return { x, y };
}

export function buildGrid(spec: GridViewSpec, handlers: GridViewHandlers): HTMLElement {
  const { grid, gridId, cell } = spec;
  const interactive = spec.interactive !== false;
  const root = el('div', {
    class: `grid${spec.dim === true ? ' grid-dim' : ''}`,
    testid: spec.testid,
    style: {
      '--cols': String(grid.width),
      '--rows': String(grid.height),
      '--cell': `${cell}px`,
    },
    dataset: { gridId, cols: String(grid.width), rows: String(grid.height) },
  });

  const hover = el('div', { class: 'grid-hover', attrs: { 'aria-hidden': 'true' } });
  hover.hidden = true;
  root.appendChild(hover);

  const hideHover = (): void => {
    hover.hidden = true;
  };

  for (const stack of [...grid.items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    let def;
    try {
      def = getItemDef(stack.itemId);
    } catch {
      continue;
    }
    const fp = itemFootprint(stack.itemId, stack.rotated);
    const selected = spec.selectedUid !== null && spec.selectedUid === stack.uid;
    const area = fp.width * fp.height;
    const label = `${def.name} ×${stack.count}，${QUALITY_LABELS[def.quality]}，第 ${stack.y + 1} 行第 ${stack.x + 1} 列`;

    const item = el(
      'button',
      {
        class: [
          'gitem',
          `q-${def.quality}`,
          selected ? 'selected' : '',
          area >= 2 ? 'is-big' : '',
          spec.dim === true ? 'gitem-dim' : '',
        ]
          .filter(Boolean)
          .join(' '),
        testid: spec.itemTestid,
        title: `${def.name} ×${stack.count} · ${qualityName(def.quality)} ${qualityPips(def.quality)}\n${def.description}`,
        attrs: { type: 'button', 'aria-label': label, 'aria-pressed': selected ? 'true' : 'false' },
        dataset: {
          uid: stack.uid,
          grid: gridId,
          itemId: stack.itemId,
          quality: def.quality,
        },
        style: {
          '--x': String(stack.x),
          '--y': String(stack.y),
          '--w': String(fp.width),
          '--h': String(fp.height),
        },
      },
      ...buildItemChildren(stack.itemId, stack.count, area, handlers.iconUrl),
    );

    if (interactive) {
      item.setAttribute('draggable', 'true');
      item.addEventListener('click', (event) => {
        event.stopPropagation();
        handlers.onSelect?.(gridId, stack.uid);
      });
      item.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        event.stopPropagation();
        handlers.onContext?.(gridId, stack.uid);
      });
      item.addEventListener('dragstart', (event) => {
        const dragEvent = event as DragEvent;
        if (dragEvent.dataTransfer !== null) {
          dragEvent.dataTransfer.effectAllowed = 'move';
          try {
            dragEvent.dataTransfer.setData('text/plain', `${gridId}:${stack.uid}`);
          } catch {
            // Some embedded browsers restrict dataTransfer writes; internal state still works.
          }
        }
        handlers.setDrag({ gridId, uid: stack.uid });
        item.classList.add('dragging');
      });
      item.addEventListener('dragend', () => {
        item.classList.remove('dragging');
        handlers.setDrag(null);
        hideHover();
      });
    } else {
      item.setAttribute('draggable', 'false');
    }
    root.appendChild(item);
  }

  if (interactive && handlers.onDrop !== undefined) {
    root.addEventListener('dragover', (event) => {
      const drag = handlers.getDrag();
      if (drag === null) return;
      event.preventDefault();
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'move';
      const { x, y } = cellFromEvent(event, root, grid);
      hover.hidden = false;
      hover.style.left = `${x * cell}px`;
      hover.style.top = `${y * cell}px`;
    });
    root.addEventListener('dragleave', (event) => {
      const related = (event as DragEvent).relatedTarget;
      if (related instanceof Node && root.contains(related)) return;
      hideHover();
    });
    root.addEventListener('drop', (event) => {
      const drag = handlers.getDrag();
      if (drag === null) return;
      event.preventDefault();
      const { x, y } = cellFromEvent(event, root, grid);
      hideHover();
      handlers.setDrag(null);
      handlers.onDrop?.(drag, gridId, x, y);
    });
  }

  return root;
}

/** Build icon + name + count + quality pips for a stack (shared with detail views). */
export function buildItemChildren(
  itemId: string,
  count: number,
  area: number,
  iconUrl: (iconKey: string) => string | null,
): HTMLElement[] {
  const def = getItemDef(itemId);
  const children: HTMLElement[] = [];
  const url = iconUrl(def.iconKey);
  if (url !== null) {
    children.push(
      el('img', {
        class: 'gicon',
        attrs: { src: url, alt: '', draggable: 'false' },
      }),
    );
  } else {
    children.push(
      el('span', { class: `gicon gicon-fallback q-bg-${def.quality}`, text: def.name.slice(0, 1) }),
    );
  }
  if (area >= 4) {
    children.push(el('span', { class: 'gname', text: def.name }));
  }
  if (area >= 2) {
    children.push(
      el('span', {
        class: 'gpips',
        text: qualityPips(def.quality),
        attrs: { 'aria-hidden': 'true' },
      }),
    );
  }
  if (count > 1) children.push(el('span', { class: 'gcount', text: `×${count}` }));
  return children;
}

/** Small inline icon + name used in detail sidebars. */
export function buildItemBadge(
  itemId: string,
  count: number,
  iconUrl: (iconKey: string) => string | null,
): HTMLElement {
  const def = getItemDef(itemId);
  const url = iconUrl(def.iconKey);
  return el(
    'span',
    { class: `item-badge q-${def.quality}` },
    url !== null
      ? el('img', { class: 'gicon', attrs: { src: url, alt: '', draggable: 'false' } })
      : el('span', { class: 'gicon gicon-fallback', text: def.name.slice(0, 1) }),
    el('span', { class: 'badge-name', text: def.name }),
    el('span', { class: 'badge-count', text: `×${count}` }),
  );
}

export { qualityLevel };
