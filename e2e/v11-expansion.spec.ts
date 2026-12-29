import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_URL = `${pathToFileURL(path.resolve(HERE, '..', 'dist', 'game.html')).href}?test=1`;

async function boot(
  page: Page,
): Promise<{ consoleErrors: string[]; pageErrors: string[]; requests: string[] }> {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const requests: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(GAME_URL, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.sjzReady === 'true', null, {
    timeout: 25_000,
  });
  await page.waitForSelector('[data-testid="base-screen"]');
  return { consoleErrors, pageErrors, requests };
}

function assertClean(net: {
  consoleErrors: string[];
  pageErrors: string[];
  requests: string[];
}): void {
  expect(
    net.requests.filter(
      (u) => !u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:'),
    ),
  ).toEqual([]);
  expect(net.consoleErrors).toEqual([]);
  expect(net.pageErrors).toEqual([]);
}

test.describe('v1.1 content, maps, attachments and locks', () => {
  test('offers five maps, persists selected map, and launches into that map', async ({ page }) => {
    const net = await boot(page);
    const maps = await page.evaluate(() => window.__SJZ_DEBUG__?.getMaps() ?? []);
    expect(maps.length).toBeGreaterThanOrEqual(5);
    expect(maps.map((m) => m.difficulty)).toEqual(expect.arrayContaining([1, 2, 3, 4, 5]));
    await expect(page.locator('[data-testid="map-card-camp_mist"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.locator('[data-testid="map-card-relay_road"]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid="map-card-relay_road"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.sjzReady === 'true', null, {
      timeout: 25_000,
    });
    const persisted = await page.evaluate(() => window.__SJZ_DEBUG__?.getState());
    expect(persisted?.selectedMapId).toBe('relay_road');
    await expect(page.locator('[data-testid="map-card-relay_road"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.locator('[data-testid="start-raid"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'raid', null, {
      timeout: 10_000,
    });
    const state = await page.evaluate(() => window.__SJZ_DEBUG__?.getState());
    expect(state?.sim?.mapId).toBe('relay_road');
    expect(state?.sim?.difficulty).toBe(2);
    await expect(page.locator('[data-testid="hud-zone"]')).toContainText('断桥');
    await page.screenshot({ path: 'tools/.artifacts/v11-map-hud.png' });
    assertClean(net);
  });

  test('gunsmith installs and detaches attachments with live stat preview and sell guard', async ({
    page,
  }) => {
    const net = await boot(page);
    await expect(page.locator('[data-testid="shop-buy-weapon_shotgun"]')).toBeVisible();
    await expect(page.locator('[data-testid="shop-buy-ammo_shell"]')).toBeVisible();

    await page.evaluate(() => window.__SJZ_DEBUG__?.grantMoney(5000));
    await page.locator('[data-testid="shop-buy-weapon_carbine"]').click();
    await page.locator('[data-testid="shop-buy-att_red_dot"]').click();
    await page.waitForTimeout(200);
    const before = await page.evaluate(() => window.__SJZ_DEBUG__?.getState());
    const carbine = before?.save.stash.items.find((s) => s.itemId === 'weapon_carbine');
    expect(carbine).toBeTruthy();

    await page.locator('[data-testid="gunsmith-open"]').click();
    await page.waitForSelector('[data-testid="gunsmith-modal"]', { state: 'visible' });
    await page.locator('[data-testid="gunsmith-weapon"][data-item-id="weapon_carbine"]').click();
    await page.locator('[data-testid="gunsmith-install-att_red_dot"]').click();
    await page.waitForTimeout(200);

    const installed = await page.evaluate((uid) => {
      const s = window.__SJZ_DEBUG__?.getState();
      return s?.save.weaponMods?.[uid];
    }, carbine!.uid);
    expect(installed?.sight).toBeTruthy();
    await expect(page.locator('[data-testid="gunsmith-stat-spread"]')).toHaveAttribute(
      'data-changed',
      'true',
    );
    await page.screenshot({ path: 'tools/.artifacts/v11-gunsmith.png' });

    // Close, ensure weapon with mods cannot be sold, then reopen and detach.
    await page.locator('[data-testid="gunsmith-close"]').click();
    await page.locator(`[data-testid="stash-item"][data-uid="${carbine!.uid}"]`).click();
    await expect(page.locator('[data-testid="action-sell"]')).toBeDisabled();
    await page.locator('[data-testid="action-gunsmith"]').click();
    await page.locator(`[data-testid="gunsmith-weapon"][data-uid="${carbine!.uid}"]`).click();
    await page.locator('[data-testid="gunsmith-detach-sight"]').click();
    await page.waitForTimeout(200);
    const after = await page.evaluate((uid) => {
      const s = window.__SJZ_DEBUG__?.getState();
      return s?.save.weaponMods?.[uid];
    }, carbine!.uid);
    expect(after?.sight ?? null).toBeNull();
    assertClean(net);
  });

  test('keycard door opens without consuming card; lockpick unlocks and then loots a locked container', async ({
    page,
  }) => {
    const net = await boot(page);
    await page.evaluate(() => window.__SJZ_DEBUG__?.grantMoney(500));
    await page.locator('[data-testid="shop-buy-lockpick"]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid="stash-item"][data-item-id="lockpick"]').first().click();
    await page.locator('[data-testid="action-supply"]').click();
    await page.waitForTimeout(150);
    const supplied = await page.evaluate(
      () => window.__SJZ_DEBUG__?.getState().save.loadout.tools?.lockpick ?? 0,
    );
    expect(supplied).toBeGreaterThanOrEqual(1);

    expect(
      await page.evaluate(
        () => window.__SJZ_DEBUG__?.startRaid('v11-lock-seed', 'relay_road') ?? false,
      ),
    ).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'raid');
    await page.waitForTimeout(400);
    // Freeze enemy AI so this deterministic interaction test is not interrupted by a nearby patrol.
    await page.evaluate(() => window.__SJZ_DEBUG__?.setAiEnabled(false));

    // Keycard door.
    const doors = await page.evaluate(() => window.__SJZ_DEBUG__?.getDoors() ?? []);
    const cardDoor = doors.find((d) => d.lockKind === 'keycard');
    expect(cardDoor).toBeTruthy();
    if (cardDoor !== undefined) {
      expect(
        await page.evaluate(
          (id) => window.__SJZ_DEBUG__?.giveBackpackItem(id, 1) ?? false,
          cardDoor.requiredItemId,
        ),
      ).toBe(true);
      const beforeValue = await page.evaluate(
        () => window.__SJZ_DEBUG__?.getState().sim?.lootValue ?? 0,
      );
      await page.evaluate(({ x, y }) => window.__SJZ_DEBUG__?.teleport(x, y), {
        x: (cardDoor.cx + 0.5) * 32 - 28,
        y: (cardDoor.cy + 0.5) * 32,
      });
      await page.waitForTimeout(150);
      await page.keyboard.press('KeyE');
      await page.waitForFunction(
        (id) => window.__SJZ_DEBUG__?.getDoors().find((d) => d.id === id)?.opened === true,
        cardDoor.id,
        { timeout: 5000 },
      );
      const afterValue = await page.evaluate(
        () => window.__SJZ_DEBUG__?.getState().sim?.lootValue ?? 0,
      );
      expect(afterValue).toBe(beforeValue); // card retained
    }

    // Lockpick-locked container (two phases: unlock, then search).
    const lockedContainer = await page.evaluate(
      () =>
        (window.__SJZ_DEBUG__?.getContainers() ?? []).find((c) => c.lockKind === 'lockpick') ??
        null,
    );
    if (lockedContainer !== null) {
      await page.evaluate(({ x, y }) => window.__SJZ_DEBUG__?.teleport(x, y), {
        x: lockedContainer.x - 24,
        y: lockedContainer.y,
      });
      await page.waitForTimeout(150);
      await page.keyboard.down('KeyE');
      await page.waitForFunction(
        (id) => window.__SJZ_DEBUG__?.getContainers().find((c) => c.id === id)?.unlocked === true,
        lockedContainer.id,
        { timeout: 6000 },
      );
      await page.keyboard.up('KeyE');
      await page.waitForTimeout(200);
      await page.keyboard.down('KeyE');
      await page.waitForFunction(
        (id) => window.__SJZ_DEBUG__?.getContainers().find((c) => c.id === id)?.opened === true,
        lockedContainer.id,
        { timeout: 6000 },
      );
      await page.keyboard.up('KeyE');
    }
    await page.screenshot({ path: 'tools/.artifacts/v11-locks.png' });
    assertClean(net);
  });
});

test.describe('v1.1 collectibles and archive', () => {
  test('only secured/extracted collectibles enter the archive and show in the collection modal', async ({
    page,
  }) => {
    const net = await boot(page);
    expect(
      await page.evaluate(
        () => window.__SJZ_DEBUG__?.startRaid('v11-collection-seed', 'camp_mist') ?? false,
      ),
    ).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'raid');
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__SJZ_DEBUG__?.setAiEnabled(false));
    expect(
      await page.evaluate(
        () => window.__SJZ_DEBUG__?.giveBackpackItem('col_rail_ticket', 1) ?? false,
      ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => window.__SJZ_DEBUG__?.giveBackpackItem('col_glass_plate', 1) ?? false,
      ),
    ).toBe(true);
    const active = await page.evaluate(
      () => window.__SJZ_DEBUG__?.getActiveExtracts().find((e) => e.active) ?? null,
    );
    expect(active).not.toBeNull();
    if (active !== null) {
      await page.evaluate(({ x, y }) => window.__SJZ_DEBUG__?.teleport(x, y), active);
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => window.__SJZ_DEBUG__?.startExtract() ?? false)).toBe(true);
      await page.waitForFunction(
        () => document.documentElement.dataset.sjzScreen === 'result',
        null,
        {
          timeout: 14_000,
        },
      );
      await expect(page.locator('[data-testid="result-new-collection"]')).toContainText('褪色车票');
      await page.locator('[data-testid="result-base"]').click();
      await page.waitForFunction(() => document.documentElement.dataset.sjzScreen === 'base');
      await page.locator('[data-testid="collection-open"]').click();
      await page.waitForSelector('[data-testid="collection-modal"]', { state: 'visible' });
      await expect(page.locator('[data-testid="collection-progress"]')).toContainText('2 / 6');
      await expect(
        page.locator('[data-testid="collection-card"][data-item-id="col_rail_ticket"]'),
      ).toHaveAttribute('data-found', 'true');
      await expect(
        page.locator('[data-testid="collection-card"][data-item-id="col_glass_plate"]'),
      ).toHaveAttribute('data-found', 'true');
      await expect(
        page.locator('[data-testid="collection-card"][data-item-id="col_city_seal"]'),
      ).toHaveAttribute('data-found', 'false');
      await page.screenshot({ path: 'tools/.artifacts/v11-collection.png' });
    }
    assertClean(net);
  });
});
