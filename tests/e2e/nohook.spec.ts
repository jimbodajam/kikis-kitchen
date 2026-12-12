import { expect, test, type Page } from '@playwright/test';

/**
 * Regression: the real player path must work with NO debug hook installed (as on the live
 * site). A bug once dropped every player command unless window.__kiki existed, and every
 * other test runs with the hook, so this one plays blind and checks pixels instead.
 * Timing-independent: it waits for visible changes rather than fixed delays.
 */
type Region = { x: number; y: number; width: number; height: number };
type Png = Awaited<ReturnType<Page['screenshot']>>;

async function waitForChange(page: Page, region: Region, baseline: Png, message: string) {
  await expect
    .poll(async () => !(await page.screenshot({ clip: region })).equals(baseline), {
      message,
      timeout: 15_000,
      intervals: [250],
    })
    .toBe(true);
}

test('without the debug hook, tapping a party then a table seats them', async ({ page }) => {
  test.slow(); // 3x the configured timeout
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?seed=7&scene=shift&debug=0');
  const canvas = page.locator('#game canvas');
  await canvas.waitFor();
  expect(await page.evaluate(() => window.__kiki)).toBeUndefined();

  const box = (await canvas.boundingBox())!;
  const at = (x: number, y: number) => ({
    x: box.x + (x / 1280) * box.width,
    y: box.y + (y / 720) * box.height,
  });
  const region = (x0: number, y0: number, x1: number, y1: number): Region => {
    const a = at(x0, y0);
    const b = at(x1, y1);
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
  };
  const frontSlot = region(40, 90, 180, 230);
  const t4Region = region(560, 400, 800, 560); // 4 seats: fits any party
  const t3Region = region(280, 400, 520, 560);

  // 1) Wait for the first party to reach the front of the line, then tap party -> table.
  await page.waitForTimeout(300);
  await waitForChange(page, frontSlot, await page.screenshot({ clip: frontSlot }), 'party 1');
  await page.waitForTimeout(1200); // finish walking into the slot
  const slot = at(110, 160);
  await page.mouse.click(slot.x, slot.y);
  await page.waitForTimeout(150);
  const t4 = at(680, 500);
  await page.mouse.click(t4.x, t4.y);
  // Baseline AFTER the taps: selecting a party makes free tables glow, and that glow must
  // not count as a change. From here only the seated party walking in changes t4.
  await page.waitForTimeout(300);
  const t4After = await page.screenshot({ clip: t4Region });
  await waitForChange(page, t4Region, t4After, 'party should walk in to table t4');

  // 2) Tapping a free table directly (no selection) seats the next arrival.
  await page.waitForTimeout(1500); // first party has left the slot
  await waitForChange(page, frontSlot, await page.screenshot({ clip: frontSlot }), 'party 2');
  await page.waitForTimeout(1200);
  const t3 = at(400, 500);
  await page.mouse.click(t3.x, t3.y);
  await page.waitForTimeout(300);
  const t3After = await page.screenshot({ clip: t3Region });
  await waitForChange(page, t3Region, t3After, 'next party should walk in to table t3');
});
