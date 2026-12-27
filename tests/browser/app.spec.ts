import { expect, test } from '@playwright/test';
import { finish, look, watch } from './watch';

test('every control works and the console stays clean', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/?quality=low');
  await expect(page.locator('.stats b')).not.toHaveText('–', { timeout: 120_000 });
  const more = page.getByRole('button', { name: 'More controls' });
  if (await more.isVisible()) await more.click();

  for (const v of [1, 0.4]) await page.locator('#c-storm').fill(String(v));
  for (const v of [0, 12, 22]) await page.locator('#c-hour').fill(String(v));
  expect((await look(page)).state).toMatchObject({ storm: 0.4, hour: 22 });
  await page.locator('#c-cycle').check();
  await expect.poll(async () => (await look(page)).state.hour).not.toBe(22);
  await page.locator('#c-cycle').uncheck();

  // Throw one of each. The app starts with five crates on the beach.
  const before = (await look(page)).kinds.length;
  for (const name of ['Crate', 'Ball', 'Plank', 'Steel']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.mouse.click(60, 230);
  }
  expect((await look(page)).kinds.slice(before)).toEqual(['crate', 'ball', 'plank', 'steel']);

  const yaw = (await look(page)).yaw, dist = (await look(page)).dist;
  await page.mouse.move(60, 200);
  await page.mouse.down();
  await page.mouse.move(120, 220, { steps: 4 });
  await page.mouse.up();
  await page.mouse.wheel(0, 200);
  await expect.poll(async () => (await look(page)).dist).toBeGreaterThan(dist);
  const now = await look(page);
  expect(now.yaw).not.toBe(yaw);
  expect(now.kinds.length).toBe(before + 4); // dragging does not throw

  await page.getByRole('button', { name: 'Fly' }).click();
  const from = (await look(page)).fly;
  await page.keyboard.down('KeyW');
  await expect.poll(async () => { const p = (await look(page)).fly; return Math.hypot(p.x - from.x, p.z - from.z); }).toBeGreaterThan(0.5);
  await page.keyboard.up('KeyW');
  await page.getByRole('button', { name: 'Orbit' }).click();
  await finish(page, problems);
});
