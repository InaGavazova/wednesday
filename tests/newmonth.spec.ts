import { test, expect } from '@playwright/test';
import { loginOk, apiAs, boardByKey, full } from './helpers.js';

const MF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

test('Project Register: Create a new month puts this month first and pins it', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const p = await boardByKey(a, 'register');
  const now = new Date(), m = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, n = MF[now.getMonth()];
  await loginOk(page);
  await page.goto(`/#b${p.id}`);
  await page.getByRole('button', { name: 'Create a new month' }).click();
  await expect(page.locator('#toast')).toContainText(n);
  const f = await full(a, p.id);
  expect(f.board.views[0].month).toBe(m);
  expect(f.board.views[0].n).toBe(f.board.meta.pin);
  await expect(page.locator('.tab').first()).toContainText(n);
  await page.getByRole('button', { name: 'Create a new month' }).click();
  await expect(page.locator('#toast')).toContainText('first and pinned');
  expect((await full(a, p.id)).board.views.filter((v: any) => v.month === m)).toHaveLength(1);
});
