import { test, expect } from '@playwright/test';
import { loginOk, apiAs, boardByKey } from './helpers.js';

// calendar size control bottom-right; entries scale; remembered per user
test('calendar size control scales the calendar and is remembered', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const s = await boardByKey(a, 's-u1');
  await loginOk(page);
  await page.goto(`/#b${s.id}`);
  await page.locator('.tab', { hasText: 'Calendar' }).first().click();
  const day = page.locator('.cal .day').first();
  const h0 = (await day.boundingBox())!.height;
  await page.locator('[data-a=calz][data-d="0.25"]').click();
  await page.locator('[data-a=calz][data-d="0.25"]').click();
  await expect.poll(async () => (await day.boundingBox())!.height).toBeGreaterThan(h0 * 1.3);
  await expect.poll(async () => JSON.parse((await (await a.get('/api/me')).json()).user.prefs || '{}').calz).toBe(1.5);
  await page.reload();
  await page.locator('.tab', { hasText: 'Calendar' }).first().click();
  await expect(page.locator('#calz')).toHaveValue('1.5');
});
