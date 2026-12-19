import { test, expect } from '@playwright/test';
import { loginOk, apiAs, boardByKey, full } from './helpers.js';

test('summary row on Project Register: colour battery for status/dropdown with counts, checkbox x / y', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const p26 = await boardByKey(a, 'register');
  const f = await full(a, p26.id);
  const pkg = f.columns.find((c: any) => c.title === 'Package'), ret = f.columns.find((c: any) => c.title === 'Returning client');
  await loginOk(page);
  await page.goto(`/#b${p26.id}`);
  await page.locator('.tab', { hasText: 'Main table' }).click();
  const sum = page.locator('tr.sum').first();
  await expect(sum.locator('.battery').first()).toBeVisible();
  const g0 = f.groups.find((g: any) => f.items.some((i: any) => i.group_id === g.id && !i.parent_id));
  const items = f.items.filter((i: any) => i.group_id === g0.id && !i.parent_id);
  const n = items.filter((i: any) => i.values[ret.id]).length;
  await expect(page.locator(`section.grp[data-g="${g0.id}"] tr.sum .ckn`)).toHaveText(`${n} / ${items.length}`);
  const titles = await page.locator(`section.grp[data-g="${g0.id}"] tr.sum .battery i`).evaluateAll(els => els.map(e => e.getAttribute('data-tip')));
  expect(titles.some(t => / \d+\/\d+ \(\d+%\)$/.test(t ?? ''))).toBe(true);
  expect(pkg).toBeTruthy();
});
