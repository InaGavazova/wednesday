import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full, userId } from './helpers.js';

test('person buttons: "+ Person" adds a button from the people list; clicking it shows only their rows', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Person buttons');
  const f = await full(a, id);
  let pc = f.columns.find((c: any) => c.type === 'people');
  if (!pc) pc = await (await a.post(`/api/boards/${id}/columns`, { data: { title: 'People', type: 'people' } })).json();
  const member = await userId(a, 'member@test.local');
  const { id: i1 } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Theirs' } })).json();
  const { id: i2 } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Not theirs' } })).json();
  await a.put(`/api/items/${i1}/values/${pc.id}`, { data: { value: [member] } });
  await a.put(`/api/items/${i2}/values/${pc.id}`, { data: { value: [] } });
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('[data-a=pbadd]').click();
  await page.locator(`#pop [data-a=pbset][data-u="${member}"]`).click();
  const btn = page.locator(`.pbtn[data-u="${member}"]`);
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(page.locator('tr[data-i] [data-f=name]')).toHaveText(['Theirs']);
  await btn.click();
  await expect(page.locator('tr[data-i] [data-f=name]')).toHaveCount(2);
  await page.reload();
  await expect(page.locator(`.pbtn[data-u="${member}"]`)).toBeVisible();
});
