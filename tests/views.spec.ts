import { test, expect } from '@playwright/test';
import { loginOk, login, apiAs, newBoard, full } from './helpers.js';

test('Main table: select rows, select all, bulk move / archive / delete', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Bulk test');
  const f = await full(a, id);
  for (const n of ['One', 'Two', 'Three', 'Four']) await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: n } });
  await loginOk(page);
  await page.goto(`/#b${id}`);
  const rows = page.locator('tr[data-i] [data-f=name]');
  await expect(rows).toHaveCount(4);
  await page.getByLabel('Select One').check();
  await page.getByLabel('Select Two').check();
  await expect(page.locator('.bulkbar')).toContainText('2 selected');
  await page.locator('.bulkbar [data-a=bsarch]').click();
  await expect(rows).toHaveText(['Three', 'Four']);
  await page.locator('th [data-a=gsel]').first().check();
  await expect(page.locator('.bulkbar')).toContainText('2 selected');
  await page.locator('.bulkbar [data-a=bsdel]').click();
  await page.locator('#pop button', { hasText: /^(Delete|Yes|OK)/ }).first().click();
  await expect(rows).toHaveCount(0);
  await expect(page.locator('.bulkbar')).toHaveCount(0);
});

test('Pin a view: the pinned view opens first; calendar Today button', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Pin test');
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('[data-a=vadd]').click();
  await page.locator('#pop button', { hasText: 'Calendar' }).click();
  await expect(page.locator('.tab.on')).toHaveText('Calendar');
  await page.locator('.tabw', { hasText: 'Calendar' }).hover();
  await page.locator('.tabw', { hasText: 'Calendar' }).locator('[data-a=vmenu]').click();
  await page.locator('#pop [data-a=vpin]').click();
  await page.reload();
  await expect(page.locator('.tab.on')).toContainText('Calendar');
  await expect(page.locator('.tab.on .pinned')).toBeVisible();
  // rename and delete a view from its ⋯ menu
  await page.locator('.tabw', { hasText: 'Calendar' }).locator('[data-a=vmenu]').click({ force: true });
  await page.locator('#pop [data-a=vren]').click();
  await page.locator('#pop input').fill('Dates');
  await page.locator('#pop input').press('Enter');
  await expect(page.locator('.tab.on')).toContainText('Dates');
  await page.reload();
  await expect(page.locator('.tab.on')).toContainText('Dates');
  const title = page.locator('#bv .tools b');
  const now = await title.textContent();
  await page.locator('[data-a=calm][data-d="1"]').click();
  await page.locator('[data-a=calm][data-d="1"]').click();
  await expect(title).not.toHaveText(now!);
  await page.getByRole('button', { name: 'Go to this month' }).click();
  await expect(title).toHaveText(now!);
  await page.locator('.tabw', { hasText: 'Dates' }).locator('[data-a=vmenu]').click({ force: true });
  await page.locator('#pop [data-a=vdel]').click();
  await page.locator('#pop button', { hasText: /^Delete$/ }).click();
  await expect(page.locator('.tabw')).toHaveCount(1);
});

test('Sidebar: My schedule opens the person\'s own schedule; quick @ chips under the update box', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const { temporaryPassword } = await (await a.post('/api/users', { data: { name: 'Jordan Tester', email: 'jordan@test.local', schedule: true } })).json();
  await login(page, 'jordan@test.local', temporaryPassword);
  await page.getByLabel('Current password').fill(temporaryPassword);
  await page.getByLabel('New password').fill('jordan-pass-1234');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByTestId('who')).toBeVisible();
  const ms = page.locator('.side [data-a=go]', { hasText: 'My schedule' });
  await expect(ms).toBeVisible();
  await ms.click();
  await expect(page.locator('h1')).toContainText('Jordan Schedule');
});

test('Updates: quick @ chips for every team member', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Chips test');
  const f = await full(a, id);
  await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Chip item' } });
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('tr[data-i]').first().locator('[data-a=upd]').click();
  const chip = page.locator('#drawer .mchips button', { hasText: '@Test' });
  await expect(chip.first()).toBeVisible();
  await chip.first().click();
  await expect(page.locator('#ut')).toHaveValue(/@Test/);
});
