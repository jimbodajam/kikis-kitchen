import { expect, test } from '@playwright/test';

/**
 * Visual playthrough with real pointer clicks (no issue()): seat, take order, counter,
 * serve, collect, clear. Saves screenshots at each stage, then fast-forwards to the summary.
 */
test('real-click playthrough reaches the summary screen', async ({ page }, testInfo) => {
  test.slow(); // 3x the configured timeout
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?seed=7&scene=shift');
  await page.waitForFunction(() => window.__kiki !== undefined);
  await page.evaluate(() => window.__kiki!.setTimeScale(0));
  const canvas = page.locator('#game canvas');
  const box = (await canvas.boundingBox())!;
  const click = async (x: number, y: number) => {
    await page.mouse.click(box.x + (x / 1280) * box.width, box.y + (y / 720) * box.height);
    await page.waitForTimeout(150);
  };
  const advance = (ms: number) => page.evaluate((m) => window.__kiki!.advance(m), ms);
  const snap = () => page.evaluate(() => window.__kiki!.snapshot());
  const shot = async (name: string) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
  };
  const until = async (pred: (s: Awaited<ReturnType<typeof snap>>) => boolean, max = 60_000) => {
    for (let t = 0; t < max; t += 250) {
      if (pred(await snap())) return;
      await advance(250);
    }
    throw new Error('condition not reached: ' + JSON.stringify(await snap()));
  };

  await until((s) => s.parties.some((p) => p.status === 'inLine'));
  await shot('01-party-in-line');

  const layout = await page.evaluate(() => window.__kiki!.getState().layout);
  const first = (await snap()).parties.find((p) => p.status === 'inLine')!;
  const table = layout.tables.find((t) => t.capacity >= first.size)!;
  // Tap the front-of-line party, then the table.
  await click(layout.lineSlots[0]!.x, layout.lineSlots[0]!.y);
  await shot('02-party-selected');
  await click(table.pos.x, table.pos.y);
  await until((s) => s.parties.some((p) => p.id === first.id && p.status === 'readyToOrder'));
  await shot('03-ready-to-order');

  // Queue: take order -> counter (drop ticket).
  await click(table.pos.x, table.pos.y);
  await click(layout.counter.pos.x, layout.counter.pos.y);
  await shot('04-queued-actions');
  await until((s) => s.kitchen.ready > 0);
  // Pick up -> serve.
  await click(layout.counter.pos.x, layout.counter.pos.y);
  await click(table.pos.x, table.pos.y);
  await until((s) => s.parties.some((p) => p.id === first.id && p.status === 'eating'));
  await shot('05-eating');
  await until((s) => s.parties.some((p) => p.id === first.id && p.status === 'readyToPay'));
  await click(table.pos.x, table.pos.y);
  await until((s) => s.tips > 0);
  await page.waitForTimeout(100);
  await shot('06-tip-earned');
  await click(table.pos.x, table.pos.y);
  await click(layout.tub.pos.x, layout.tub.pos.y);
  await until((s) => s.server.hands.length === 0 && s.tables.every((t) => t.status !== 'dirty'));
  await shot('07-cleared');

  // Let the rest of the shift play out unattended, then check the summary appears.
  await advance(200_000);
  const final = await snap();
  expect(final.phase).toBe('ended');
  expect(final.tips).toBeGreaterThan(0);
  await page.waitForTimeout(2000);
  await shot('08-summary');
  // Summary scene replaced Shift, so the debug hook is uninstalled.
  expect(await page.evaluate(() => window.__kiki)).toBeUndefined();
  expect(errors).toEqual([]);
});
