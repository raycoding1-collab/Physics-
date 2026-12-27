import { expect, test, type Page } from '@playwright/test';

/** Collects console errors. Driver performance notes from screenshots are not page errors. */
export function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('GPU stall due to ReadPixels'))) problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  return problems;
}

test('page starts, controls work, console stays clean', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/?quality=low');
  await expect(page.locator('.stats b')).not.toHaveText('–', { timeout: 120_000 });
  for (const v of [0.5, 1, 0]) await page.locator('#c-storm').fill(String(v));
  for (const v of [0, 6, 12, 22, 17.6]) await page.locator('#c-hour').fill(String(v));
  await page.getByRole('button', { name: 'Fly' }).click();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  await page.getByRole('button', { name: 'Orbit' }).click();
  await page.mouse.move(200, 200);
  await page.mouse.down();
  await page.mouse.move(260, 220, { steps: 4 });
  await page.mouse.up();
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as any).ocean.renderer.gl.getError())).toBe(0);
  await expect(page.locator('#message')).toBeHidden();
  expect(problems).toEqual([]);
});
