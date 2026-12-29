/**
 * Offline contact sheet for the SJZ block-art kit — pure Node, no browser.
 * Every sprite is rendered from the same registry the game uses, scaled 2× with
 * nearest-neighbour sampling, labelled with its exact texture key.
 *
 * Output: src/art/preview/contact-sheet.png (regenerate: `node src/art/build-previews.ts`).
 */

import {
  BLOCK_TEXTURE_DEFINITIONS,
  BLOCK_TEXTURE_SUMMARY,
  renderBlockTexture,
} from '../gfx/catalog.ts';
import { PALETTE, PALETTE_NAMES } from '../gfx/palette.ts';
import { PixelBuffer } from '../gfx/pixelBuffer.ts';
import type { TextureDefinition, TextureGroup } from '../gfx/types.ts';
import { drawText, textHeight, textWidth } from './pixelFont.ts';

const SCALE = 2;
const COLS = 8;
const CELL_W = 172;
const CARD_GAP = 6;
const PAD = 16;
const SHEET_W = PAD * 2 + COLS * CELL_W - CARD_GAP;
const CARD_W = CELL_W - CARD_GAP;

const GROUP_LABELS: Readonly<Record<TextureGroup, string>> = {
  terrain: 'TERRAIN — GROUND TILES',
  wall: 'WALL — 2.5D BLOCK WALLS',
  container: 'CONTAINER — LOOTABLE OBJECTS',
  character: 'CHARACTER — PLAYER (4 FACINGS × IDLE/WALK)',
  enemy: 'ENEMY — RAIDER / GUARD / ELITE + DUMMY',
  item: 'ITEM — PICKUPS & INVENTORY ICONS',
  fx: 'FX — CROSSHAIR / FLASHES / TRACERS / IMPACTS',
  ui: 'UI — QUALITY BADGES (COLOR + COUNT)',
  prop: 'PROP — EXTRACTION & WORLD PROPS',
};

const GROUP_ORDER: readonly TextureGroup[] = [
  'terrain',
  'wall',
  'container',
  'character',
  'enemy',
  'item',
  'fx',
  'ui',
  'prop',
];

interface RowLayout {
  readonly defs: readonly TextureDefinition[];
  readonly maxH: number;
  readonly rowH: number;
}

interface GroupLayout {
  readonly group: TextureGroup;
  readonly rows: readonly RowLayout[];
}

function buildLayout(): GroupLayout[] {
  const layout: GroupLayout[] = [];
  for (const group of GROUP_ORDER) {
    const defs = BLOCK_TEXTURE_DEFINITIONS.filter((def) => def.group === group);
    if (defs.length === 0) continue;
    const rows: RowLayout[] = [];
    for (let i = 0; i < defs.length; i += COLS) {
      const chunk = defs.slice(i, i + COLS);
      const maxH = Math.max(...chunk.map((def) => def.height * SCALE));
      rows.push({ defs: chunk, maxH, rowH: Math.max(78, maxH + 26) });
    }
    layout.push({ group, rows });
  }
  return layout;
}

/** Build the full labelled contact sheet as a pixel buffer. */
export function buildContactSheet(): PixelBuffer {
  const layout = buildLayout();

  // ── pass 1: measure height ────────────────────────────────────────────────
  let measure = PAD;
  measure += 15 + 6; // title (scale 3)
  measure += 10 + 12; // subtitle
  for (const groupLayout of layout) {
    measure += 10 + 6; // group header
    for (const row of groupLayout.rows) measure += row.rowH;
    measure += 10;
  }
  measure += 10 + 8; // palette header
  const paletteCols = 8;
  const paletteCellW = Math.floor((SHEET_W - PAD * 2) / paletteCols);
  const paletteRows = Math.ceil(PALETTE_NAMES.length / paletteCols);
  measure += paletteRows * 34 + 8;
  measure += textHeight(2) + PAD;

  const sheet = new PixelBuffer(SHEET_W, measure);
  sheet.fill('abyss');

  // ── title block ────────────────────────────────────────────────────────────
  let y = PAD;
  drawText(sheet, PAD, y, 'SJZ BLOCK ART KIT', 'white', 3);
  y += 15 + 6;
  const subtitle = `M0-02 / ${BLOCK_TEXTURE_DEFINITIONS.length} TEXTURES / ${PALETTE_NAMES.length} COLORS / 32 PX GRID`;
  drawText(sheet, PAD, y, subtitle, 'highlight', 2);
  // small accent square at the right end of the title
  const accentX = SHEET_W - PAD - 42;
  sheet.fillRect(accentX, PAD + 1, 42, 12, 'cyan');
  sheet.fillRect(accentX + 6, PAD + 5, 30, 4, 'abyss');
  y += 10 + 12;

  // ── groups ─────────────────────────────────────────────────────────────────
  for (const groupLayout of layout) {
    const group = groupLayout.group;
    const count = BLOCK_TEXTURE_SUMMARY[group];
    drawText(sheet, PAD, y, `${GROUP_LABELS[group]}  [${count}]`, 'gold', 2);
    y += 10 + 4;
    sheet.hline(PAD, y, SHEET_W - PAD * 2, 'wall');
    y += 2;

    for (const row of groupLayout.rows) {
      for (let col = 0; col < row.defs.length; col += 1) {
        const def = row.defs[col];
        if (def === undefined) continue;
        const cardX = PAD + col * CELL_W;
        const cardY = y;
        const cardH = row.rowH - CARD_GAP;
        // card background + 1px bevel so light sprites read against the sheet
        sheet.fillRect(cardX, cardY, CARD_W, cardH, 'ground');
        sheet.hline(cardX, cardY, CARD_W, 'wall');
        sheet.vline(cardX, cardY, cardH, 'wall');
        sheet.hline(cardX, cardY + cardH - 1, CARD_W, 'abyss');
        sheet.vline(cardX + CARD_W - 1, cardY, cardH, 'abyss');

        const sprite = renderBlockTexture(def.key).scaled(SCALE);
        const sx = cardX + Math.floor((CARD_W - sprite.width) / 2);
        const sy = cardY + 4 + Math.floor((row.maxH - sprite.height) / 2);
        sheet.blit(sprite, sx, sy);

        const label = def.key.toUpperCase();
        const labelW = textWidth(label, 2);
        const labelX = cardX + Math.max(3, Math.floor((CARD_W - labelW) / 2));
        drawText(sheet, labelX, cardY + row.maxH + 8, label, 'white', 2);
      }
      y += row.rowH;
    }
    y += 10;
  }

  // ── palette legend ─────────────────────────────────────────────────────────
  drawText(sheet, PAD, y, `PALETTE — ${PALETTE_NAMES.length} LOCKED COLORS`, 'gold', 2);
  y += 10 + 8;
  for (let i = 0; i < PALETTE_NAMES.length; i += 1) {
    const name = PALETTE_NAMES[i];
    if (name === undefined) continue;
    const px = PAD + (i % paletteCols) * paletteCellW;
    const py = y + Math.floor(i / paletteCols) * 34;
    sheet.fillRect(px, py, 22, 22, name);
    sheet.hline(px, py, 22, 'highlight');
    sheet.vline(px, py, 22, 'highlight');
    sheet.hline(px, py + 21, 22, 'abyss');
    sheet.vline(px + 21, py, 22, 'abyss');
    drawText(sheet, px + 28, py + 1, name.toUpperCase(), 'white', 2);
    drawText(sheet, px + 28, py + 13, PALETTE[name].toUpperCase(), 'highlight', 2);
  }
  y += paletteRows * 34 + 8;

  drawText(
    sheet,
    PAD,
    y,
    'GENERATED BY SRC/GFX — PURE PROCEDURAL PIXELS — NO EXTERNAL ART',
    'highlight',
    1,
  );
  return sheet;
}
