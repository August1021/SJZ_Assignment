import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_URL = `${pathToFileURL(path.resolve(HERE, '..', 'dist', 'game.html')).href}?test=1`;

interface DebugSnapshot {
  screen: 'loading' | 'base' | 'raid' | 'result';
  inventoryOpen: boolean;
  pauseOpen: boolean;
  save: {
    money: number;
    stash: { items: { uid: string; itemId: string; count: number }[] };
    loadout: {
      sidearmItemUid: string | null;
      primaryItemUid: string | null;
      armorItemUid: string | null;
    };
    stats: {
      raids: number;
      extracts: number;
      deaths: number;
      timeouts: number;
      kills: number;
      lootValue: number;
    };
  };
  sim: {
    status: 'running' | 'ended';
    reason: string | null;
    paused: boolean;
    lootValue: number;
    player: { x: number; y: number; hp: number; weaponName: string; magAmmo: number };
    tutorial: { moved: boolean; openedContainer: boolean; extractedStarted: boolean };
  } | null;
}

async function boot(
  page: Page,
): Promise<{ consoleErrors: string[]; pageErrors: string[]; requests: string[] }> {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const requests: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(GAME_URL, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.sjzReady === 'true', null, {
    timeout: 25_000,
  });
  await page.waitForSelector('[data-testid="base-screen"]', { timeout: 10_000 });
  await expect(page).toHaveTitle(/SJZ/);
  return { consoleErrors, pageErrors, requests };
}

async function state(page: Page): Promise<DebugSnapshot> {
  return page.evaluate(() => {
    const api = window.__SJZ_DEBUG__;
    if (api === undefined) throw new Error('__SJZ_DEBUG__ is missing on ?test=1');
    return api.getState() as unknown as DebugSnapshot;
  });
}

test.describe('SJZ M1 offline single-file game flow', () => {
  test('boots base offline, starts a raid, HUD appears, movement and Tab pause work', async ({
    page,
  }) => {
    const net = await boot(page);
    await page.screenshot({ path: 'tools/.artifacts/e2e-base.png' });

    const baseState = await state(page);
    expect(baseState.screen).toBe('base');
    expect(baseState.save.stash.items.length).toBeGreaterThan(0);
    await expect(page.locator('[data-testid="base-money"]')).toContainText('¥');
    await expect(page.locator('[data-testid="start-raid"]')).toBeEnabled();

    await page.locator('[data-testid="start-raid"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'raid', null, {
      timeout: 10_000,
    });
    await page.waitForSelector('[data-testid="hud-root"]', { timeout: 5_000 });
    await page.waitForTimeout(500);

    const raid = await state(page);
    expect(raid.screen).toBe('raid');
    expect(raid.sim?.status).toBe('running');
    expect(raid.sim?.player.hp).toBe(100);
    expect(raid.sim?.player.weaponName).toBe('铆钉手枪');
    await expect(page.locator('[data-testid="hud-hp"]')).toContainText('100');
    await expect(page.locator('[data-testid="hud-weapon"]')).toContainText('铆钉手枪');
    await expect(page.locator('canvas')).toHaveCount(1);
    const canvasBox = await page.locator('canvas').boundingBox();
    expect(canvasBox?.width ?? 0).toBeGreaterThan(500);
    await page.screenshot({ path: 'tools/.artifacts/e2e-raid.png' });

    // D key moves the simulation player and sets the tutorial flag.
    const beforeX = raid.sim?.player.x ?? 0;
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(650);
    await page.keyboard.up('KeyD');
    const moved = await state(page);
    expect(moved.sim?.player.x ?? 0).toBeGreaterThan(beforeX + 20);
    expect(moved.sim?.tutorial.moved).toBe(true);

    // Tab opens inventory and pauses; closing it resumes.
    await page.keyboard.press('Tab');
    await page.waitForSelector('[data-testid="inventory-modal"]', { state: 'visible' });
    const inv = await state(page);
    expect(inv.inventoryOpen).toBe(true);
    expect(inv.sim?.paused).toBe(true);
    await expect(page.locator('[data-testid="inv-backpack-grid"]')).toBeVisible();
    await page.screenshot({ path: 'tools/.artifacts/e2e-inventory.png' });
    await page.keyboard.press('Tab');
    await page.waitForFunction(
      () => window.__SJZ_DEBUG__?.getState().inventoryOpen === false,
      null,
      {
        timeout: 5_000,
      },
    );
    const resumed = await state(page);
    expect(resumed.inventoryOpen).toBe(false);
    expect(resumed.sim?.paused).toBe(false);

    const external = net.requests.filter(
      (url) => !url.startsWith('file:') && !url.startsWith('data:') && !url.startsWith('blob:'),
    );
    expect(external).toEqual([]);
    expect(net.consoleErrors).toEqual([]);
    expect(net.pageErrors).toEqual([]);
  });

  test('loot → take → extract → result → base → reload persistence', async ({ page }) => {
    const net = await boot(page);

    // Seed the raid deterministically and enter.
    expect(
      await page.evaluate(() => window.__SJZ_DEBUG__?.startRaid('e2e-loot-seed') ?? false),
    ).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'raid', null, {
      timeout: 10_000,
    });
    await page.waitForSelector('[data-testid="hud-root"]');
    await page.waitForTimeout(400);

    // Teleport next to the first crate, hold E until the seeded loot is rolled.
    const crate = await page.evaluate(() => {
      const containers = window.__SJZ_DEBUG__?.getContainers() ?? [];
      return containers.find((c) => c.kind === 'crate') ?? containers[0] ?? null;
    });
    expect(crate).not.toBeNull();
    if (crate === null) throw new Error('map has no container');
    expect(
      await page.evaluate(({ x, y }) => window.__SJZ_DEBUG__?.teleport(x - 26, y) ?? false, {
        x: crate.x,
        y: crate.y,
      }),
    ).toBe(true);
    await page.waitForTimeout(200);
    await page.keyboard.down('KeyE');
    await page.waitForFunction(
      (id) => window.__SJZ_DEBUG__?.getContainers().find((c) => c.id === id)?.opened === true,
      crate.id,
      { timeout: 6_000 },
    );
    await page.keyboard.up('KeyE');
    await page.waitForTimeout(250);

    // Open inventory: the opened crate's grid should contain at least one stack.
    await page.keyboard.press('Tab');
    await page.waitForSelector('[data-testid="inventory-modal"]', { state: 'visible' });
    await page.waitForTimeout(250);
    const containerItems = page.locator(
      '[data-testid="inv-container-grid"] [data-testid="inv-item"]',
    );
    expect(await containerItems.count()).toBeGreaterThan(0);
    const firstItemId = await containerItems.first().getAttribute('data-item-id');
    expect(firstItemId).toBeTruthy();
    await containerItems.first().click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid="inv-take"]').click();
    await page.waitForTimeout(250);
    expect(
      await page.locator('[data-testid="inv-backpack-grid"] [data-testid="inv-item"]').count(),
    ).toBeGreaterThan(0);
    const looted = await state(page);
    expect(looted.sim?.lootValue ?? 0).toBeGreaterThan(0);
    const lootValue = looted.sim?.lootValue ?? 0;
    await page.screenshot({ path: 'tools/.artifacts/e2e-loot-taken.png' });

    // Close inventory, teleport to an active extract, start 8s channel.
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => window.__SJZ_DEBUG__?.getState().inventoryOpen === false);
    const active = await page.evaluate(() => {
      const extracts = window.__SJZ_DEBUG__?.getActiveExtracts() ?? [];
      return extracts.find((e) => e.active) ?? null;
    });
    expect(active).not.toBeNull();
    if (active === null) throw new Error('no active extract');
    await page.evaluate(({ x, y }) => window.__SJZ_DEBUG__?.teleport(x, y) ?? false, {
      x: active.x,
      y: active.y,
    });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.__SJZ_DEBUG__?.startExtract() ?? false)).toBe(true);

    // Wait for the real 8s extraction channel to finish and the result screen to show.
    await page.waitForFunction(
      () => document.documentElement.dataset.sjzScreen === 'result',
      null,
      { timeout: 14_000 },
    );
    await expect(page.locator('[data-testid="result-title"]')).toContainText('撤离成功');
    await expect(page.locator('[data-testid="result-loot-value"]')).toContainText(`¥${lootValue}`);
    await page.screenshot({ path: 'tools/.artifacts/e2e-result.png' });

    const resultState = await state(page);
    expect(resultState.save.stats.extracts).toBe(1);
    expect(resultState.save.stats.raids).toBe(1);
    expect(resultState.save.stash.items.some((i) => i.itemId === firstItemId)).toBe(true);

    await page.locator('[data-testid="result-base"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'base', null, {
      timeout: 8_000,
    });
    await page.waitForSelector('[data-testid="base-screen"]');
    const baseBack = await state(page);
    expect(baseBack.screen).toBe('base');
    expect(baseBack.save.stats.extracts).toBe(1);
    expect(baseBack.save.stash.items.some((i) => i.itemId === firstItemId)).toBe(true);

    // Reload is a hard page reload of the offline file: save must survive localStorage.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.sjzReady === 'true', null, {
      timeout: 25_000,
    });
    await page.waitForSelector('[data-testid="base-screen"]');
    const persisted = await state(page);
    expect(persisted.screen).toBe('base');
    expect(persisted.save.stats.extracts).toBe(1);
    expect(persisted.save.stash.items.some((i) => i.itemId === firstItemId)).toBe(true);
    await expect(page.locator('[data-testid="base-money"]')).toContainText('¥');

    const external = net.requests.filter(
      (url) => !url.startsWith('file:') && !url.startsWith('data:') && !url.startsWith('blob:'),
    );
    expect(external).toEqual([]);
    expect(net.consoleErrors).toEqual([]);
    expect(net.pageErrors).toEqual([]);
  });

  test('base shop/equip UI works and an abandoned raid counts as death without keeping gear', async ({
    page,
  }) => {
    const net = await boot(page);

    // Give test money then buy a box of pistol ammo through the actual button.
    await page.evaluate(() => window.__SJZ_DEBUG__?.grantMoney(1000));
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid="base-money"]')).toContainText('¥1,000');
    await page.locator('[data-testid="shop-buy-ammo_pistol"]').click();
    await page.waitForTimeout(250);
    let s = await state(page);
    expect(s.save.money).toBe(997);
    expect(s.save.stash.items.some((i) => i.itemId === 'ammo_pistol')).toBe(true);

    // Click the new ammo stack, use "补给" to move it into the carried ammo loadout.
    const ammoTile = page.locator('[data-testid="stash-item"][data-item-id="ammo_pistol"]');
    await ammoTile.first().click();
    await page.locator('[data-testid="action-supply"]').click();
    await page.waitForTimeout(200);
    s = await state(page);
    expect(
      (s.save as unknown as { loadout: { ammo: Record<string, number> } }).loadout.ammo.ammo_pistol,
    ).toBe(25);
    expect(s.save.stash.items.some((i) => i.itemId === 'ammo_pistol')).toBe(false);

    // Equip a started primary with a debug-provided item through the normal UI action.
    expect(
      await page.evaluate(() => window.__SJZ_DEBUG__?.giveItem('weapon_rifle', 1) ?? false),
    ).toBe(true);
    await page.waitForTimeout(200);
    const rifleTile = page.locator('[data-testid="stash-item"][data-item-id="weapon_rifle"]');
    await rifleTile.first().click();
    await page.locator('[data-testid="action-equip"]').click();
    await page.waitForTimeout(200);
    s = await state(page);
    expect(s.save.loadout.primaryItemUid).not.toBeNull();
    await expect(page.locator('[data-testid="loadout-primary"]')).toContainText('山岩步枪');

    // Start a raid, pause/resume, then explicitly abandon through the real pause-menu button.
    await page.locator('[data-testid="start-raid"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'raid', null, {
      timeout: 10_000,
    });
    await page.waitForTimeout(300);
    const inRaid = await state(page);
    expect(inRaid.sim?.player.weaponName).toBe('山岩步枪');

    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="pause-overlay"]', { state: 'visible' });
    const paused = await state(page);
    expect(paused.pauseOpen).toBe(true);
    expect(paused.sim?.paused).toBe(true);
    await page.locator('[data-testid="pause-resume"]').click();
    await page.waitForFunction(() => window.__SJZ_DEBUG__?.getState().pauseOpen === false);
    expect((await state(page)).sim?.paused).toBe(false);

    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="pause-abandon"]', { state: 'visible' });
    await page.locator('[data-testid="pause-abandon"]').click();
    await page.waitForFunction(
      () => document.documentElement.dataset.sjzScreen === 'result',
      null,
      {
        timeout: 8_000,
      },
    );
    await expect(page.locator('[data-testid="result-title"]')).toContainText('行动失败');
    await page.locator('[data-testid="result-base"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'base', null, {
      timeout: 8_000,
    });
    await page.waitForTimeout(300);
    const dead = await state(page);
    expect(dead.save.stats.deaths).toBe(1);
    expect(dead.save.stash.items.some((i) => i.itemId === 'weapon_rifle')).toBe(false);
    expect(dead.save.loadout.primaryItemUid).toBeNull();
    expect(dead.save.stash.items.some((i) => i.uid === 'starter-pistol-1')).toBe(false);
    expect(dead.save.loadout.sidearmItemUid).toBeNull();

    const external = net.requests.filter(
      (url) => !url.startsWith('file:') && !url.startsWith('data:') && !url.startsWith('blob:'),
    );
    expect(external).toEqual([]);
    expect(net.consoleErrors).toEqual([]);
    expect(net.pageErrors).toEqual([]);
  });
});
