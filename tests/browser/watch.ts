import { expect, type Page } from '@playwright/test';

/** Collects console errors and warnings. Driver notes about reading pixels are not page errors. */
export function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && !m.text().includes('GPU stall due to ReadPixels'))) problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  return problems;
}

export async function finish(page: Page, problems: string[]): Promise<void> {
  expect(await page.evaluate(() => (window as any).ocean.renderer.gl.getError())).toBe(0);
  await expect(page.locator('#message')).toBeHidden();
  expect(problems).toEqual([]);
}

/** What the app holds, read from the page. */
export const look = (page: Page) => page.evaluate(() => {
  const o = (window as any).ocean;
  return {
    kinds: o.sim.props.map((p: any) => p.kind) as string[], state: { ...o.state }, yaw: o.camera.yaw as number, dist: o.camera.dist as number,
    quality: o.quality as string, fly: { ...o.camera.flyPos },
  };
});
