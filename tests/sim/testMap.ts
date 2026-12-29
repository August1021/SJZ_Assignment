import { RAID } from '../../src/data/balance';
import type { MainMapData, Point } from '../../src/data/map';

/**
 * Tiny open test arena so the core behaviour can be exercised deterministically
 * in a few milliseconds (the shipped 72x48 MAIN_MAP is exercised by E2E instead).
 */
export function makeTestMap(): MainMapData {
  const width = 24;
  const height = 16;
  const rows: string[] = [];
  for (let y = 0; y < height; y += 1) {
    if (y === 0 || y === height - 1) rows.push('#'.repeat(width));
    else rows.push(`#${'.'.repeat(width - 2)}#`);
  }
  // A short interior wall to prove collision/LOS blocking.
  rows[8] = `${rows[8]?.slice(0, 9)}#${rows[8]?.slice(10)}`;
  const playerSpawn: Point = { x: 6 * 32 + 16, y: 6 * 32 + 16 };
  return {
    width,
    height,
    tileSize: 32,
    rows,
    playerSpawn,
    zones: [
      {
        id: 'test',
        name: '测试区',
        rect: { x: 0, y: 0, width: width * 32, height: height * 32 },
        threat: 'low',
        description: 'test',
      },
    ],
    containers: [
      {
        id: 'test_crate',
        kind: 'crate',
        x: 7 * 32 + 16,
        y: 6 * 32 + 16,
        lootTableId: 'crate',
        channelMs: 1000,
      },
    ],
    enemySpawns: [
      {
        id: 'test_raider',
        kind: 'raider',
        x: 13 * 32 + 16,
        y: 6 * 32 + 16,
        patrolPoints: [{ x: 13 * 32 + 16, y: 6 * 32 + 16 }],
      },
    ],
    extracts: [
      { id: 'e_nw', name: '西北', x: 2 * 32, y: 2 * 32, radius: RAID.extractRadius },
      { id: 'e_ne', name: '东北', x: 21 * 32, y: 2 * 32, radius: RAID.extractRadius },
      { id: 'e_sw', name: '西南', x: 2 * 32, y: 13 * 32, radius: RAID.extractRadius },
      { id: 'e_se', name: '东南', x: 21 * 32, y: 13 * 32, radius: RAID.extractRadius },
    ],
  };
}
