import { test, expect } from '@playwright/test';
import { loginOk, apiAs, boardByKey, full } from './helpers.js';

// board search always there + Ctrl/Cmd+F; view tabs drag to reorder; pinning moves a view to the far left
test('board search on every view, Ctrl+F; view tabs reorder by drag; pin moves left', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const s = await boardByKey(a, 's-u1');
  await loginOk(page);
  await page.goto(`/#b${s.id}`);
  for (const n of ['Calendar', 'Main table', 'Gantt']) {
    await page.locator('.tab', { hasText: n }).first().click();
    await expect(page.locator('#q')).toBeVisible();
  }
  await page.locator('.tab', { hasText: 'Main table' }).first().click();
  await page.locator('h1').click();
  await page.keyboard.press('Control+f');
  await expect(page.locator('#q')).toBeFocused();
  // drag Gantt to the far left
  await page.locator('.tabw', { hasText: 'Gantt' }).dragTo(page.locator('.tabw').first(), { targetPosition: { x: 4, y: 10 } });
  await expect.poll(async () => (await full(a, s.id)).board.views.map((v: any) => v.n)[0]).toBe('Gantt');
  // pin Main table: it moves to the far left
  const tw = page.locator('.tabw', { hasText: 'Main table' });
  await tw.hover();
  await tw.locator('[data-a=vmenu]').click();
  await page.locator('#pop [data-a=vpin]').click();
  await expect.poll(async () => (await full(a, s.id)).board.views.map((v: any) => v.n)[0]).toBe('Main table');
  await expect(page.locator('.tabw').first()).toContainText('Main table');
});
