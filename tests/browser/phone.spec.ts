import { expect, test } from '@playwright/test';
import { finish, look, watch } from './watch';

test.use({ viewport: { width: 320, height: 560 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

test('works on a phone: small panel, tap to throw, quality levels', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/');
  await expect(page.locator('.stats b')).not.toHaveText('–', { timeout: 120_000 });
  await expect(page.locator('#c-storm')).toBeVisible();
  await expect(page.locator('#c-hour')).toBeHidden();
  const before = (await look(page)).kinds.length;
  await page.touchscreen.tap(160, 260);
  await expect.poll(async () => (await look(page)).kinds.length).toBe(before + 1);

  await page.getByRole('button', { name: 'More controls' }).tap();
  for (const q of ['Medium', 'High', 'Low']) {
    await page.getByRole('button', { name: q, exact: true }).tap();
    await expect(page.locator('.stats span')).toContainText(q.toLowerCase(), { timeout: 60_000 });
  }
  await page.getByRole('button', { name: 'Auto' }).tap();
  // Nothing may stick out sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await finish(page, problems);
});
