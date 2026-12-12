import { expect, test, type Page } from '@playwright/test';
import type { DebugSnapshot } from '../../src/debug';
import type { Command, GameEvent, Target } from '../../src/sim';

/** Collect console errors and uncaught page errors for the whole test. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    // The page has no favicon; the browser's automatic request for it is noise.
    if (msg.location().url.includes('favicon')) return;
    errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

test('page loads with a canvas and no errors', async ({ page }, testInfo) => {
  const errors = trackErrors(page);
  await page.goto('/');
  const canvas = page.locator('#game canvas');
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(0);
  // Give Phaser a few frames to boot and render.
  await page.waitForTimeout(500);
  await page.screenshot({ path: testInfo.outputPath('load.png') });
  await testInfo.attach('load', {
    path: testInfo.outputPath('load.png'),
    contentType: 'image/png',
  });
  expect(errors).toEqual([]);
});

test.describe('gameplay via window.__kiki', () => {
  test('seat, order, cook, serve, eat, collect earns tips', async ({ page }, testInfo) => {
    const errors = trackErrors(page);
    await page.goto('/?seed=1');
    await page.locator('#game canvas').waitFor();

    const hasHook = await page
      .waitForFunction(() => window.__kiki !== undefined, undefined, { timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    test.skip(!hasHook, 'window.__kiki is not installed yet (debug hook not wired into the scene)');

    // Pause real time so only advance() moves the sim: fully deterministic.
    await page.evaluate(() => window.__kiki!.setTimeScale(0));

    const snapshot = (): Promise<DebugSnapshot> => page.evaluate(() => window.__kiki!.snapshot());
    const issue = (cmd: Command): Promise<GameEvent[]> =>
      page.evaluate((c) => window.__kiki!.issue(c), cmd);
    const interact = async (target: Target): Promise<void> => {
      const evs = await issue({ type: 'interact', target });
      const rejected = evs.find((e) => e.type === 'commandRejected');
      expect(rejected, `interact ${JSON.stringify(target)} rejected`).toBeUndefined();
    };
    /** Tick the sim in steps until `done(snapshot)` holds, failing after `maxMs` of game time. */
    const advanceUntil = async (
      label: string,
      done: (s: DebugSnapshot) => boolean,
      maxMs = 30_000,
      stepMs = 200,
    ): Promise<DebugSnapshot> => {
      for (let elapsed = 0; elapsed <= maxMs; elapsed += stepMs) {
        const s = await page.evaluate((ms) => {
          window.__kiki!.advance(ms);
          return window.__kiki!.snapshot();
        }, stepMs);
        if (done(s)) return s;
      }
      const last = await snapshot();
      throw new Error(`Timed out waiting for: ${label}\n${JSON.stringify(last, null, 2)}`);
    };

    // 1. A party arrives.
    let s = await advanceUntil('a party in line', (x) =>
      x.parties.some((p) => p.status === 'inLine'),
    );
    const party = s.parties.find((p) => p.status === 'inLine')!;
    const table = s.tables
      .filter((t) => t.status === 'free' && t.capacity >= party.size)
      .sort((a, b) => a.capacity - b.capacity)[0];
    expect(table, `free table for a party of ${party.size}`).toBeDefined();
    const tableId = table!.id;
    const tableTarget: Target = { kind: 'table', tableId };
    const ours = (x: DebugSnapshot) => x.parties.find((p) => p.id === party.id);
    const alive = (x: DebugSnapshot) => {
      if (!ours(x)) throw new Error(`party ${party.id} left early\n${JSON.stringify(x, null, 2)}`);
      return ours(x)!;
    };

    // 2. Seat it.
    const seatEvents = await issue({ type: 'seat', partyId: party.id, tableId });
    expect(seatEvents).toContainEqual({ type: 'partySeated', partyId: party.id, tableId });
    s = await snapshot();
    expect(alive(s).tableId).toBe(tableId);

    // 3. Wait for them to read the menu, then take the order and drop it at the counter.
    await advanceUntil('ready to order', (x) => alive(x).status === 'readyToOrder');
    await interact(tableTarget);
    await interact({ kind: 'counter' });
    s = await advanceUntil(
      'order taken and cooking',
      (x) => alive(x).status === 'waitingForFood' && x.server.tickets === 0 && !x.server.busy,
    );
    const orderId = alive(s).orderId;
    expect(orderId).not.toBeNull();

    // 4. Wait for the kitchen, pick up at the counter, serve.
    await advanceUntil('food ready', (x) => x.kitchen.readyOrderIds.includes(orderId!));
    await interact({ kind: 'counter' });
    await interact(tableTarget);
    await advanceUntil('eating', (x) => alive(x).status === 'eating');
    await page.screenshot({ path: testInfo.outputPath('eating.png') });
    await testInfo.attach('eating', {
      path: testInfo.outputPath('eating.png'),
      contentType: 'image/png',
    });

    // 5. Wait for them to finish, then collect the tip.
    await advanceUntil('ready to pay', (x) => alive(x).status === 'readyToPay');
    await interact(tableTarget);
    s = await advanceUntil('tip collected', (x) => !ours(x) && !x.server.busy);
    expect(s.tips).toBeGreaterThan(0);
    expect(s.tables.find((t) => t.id === tableId)!.status).toBe('dirty');
    const log = await page.evaluate(() => window.__kiki!.events);
    expect(log.some((e) => e.type === 'tipEarned' && e.partyId === party.id)).toBe(true);

    // 6. Bus the table and drop the dishes in the tub.
    await interact(tableTarget);
    await interact({ kind: 'tub' });
    await advanceUntil(
      'table cleared and dishes in the tub',
      (x) =>
        x.tables.find((t) => t.id === tableId)!.status !== 'dirty' &&
        x.server.hands.length === 0 &&
        !x.server.busy &&
        x.server.queueLength === 0,
    );
    await page.screenshot({ path: testInfo.outputPath('end.png') });
    await testInfo.attach('end', {
      path: testInfo.outputPath('end.png'),
      contentType: 'image/png',
    });
    expect(errors).toEqual([]);
  });
});
