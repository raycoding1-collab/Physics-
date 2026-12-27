import { expect, test } from '@playwright/test';

test('wave height in the physics matches the real shader code', async ({ page }) => {
  await page.goto('/tests/browser/blank.html');
  const worst = await page.evaluate(async () => {
    const { compareWaves } = await import('/tests/browser/waveProbe.ts' as string);
    return compareWaves() as { points: number; height: number; sideways: number };
  });
  console.log('largest difference in metres:', worst);
  expect(worst.points).toBeGreaterThan(5000);
  expect(worst.height).toBeLessThan(0.01);
  expect(worst.sideways).toBeLessThan(0.01);
});
