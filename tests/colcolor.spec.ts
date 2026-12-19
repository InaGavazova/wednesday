import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full, boardByKey } from './helpers.js';

test('column colour from the column menu; Cashflow Reports Income has a pale tint', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Column colours');
  const f = await full(a, id);
  const col = f.columns.find((c: any) => !c.is_subitem);
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('.tab', { hasText: 'Main table' }).click();
  await page.locator(`th[data-cw="${col.id}"]`).hover();
  await page.locator(`th[data-cw="${col.id}"] [data-a=colm]`).click();
  await page.locator('#pop [data-a=colcolor]').click();
  await page.locator('#pop [data-a=colcolok][data-col="#784bd1"]').click();
  await expect.poll(async () => (await full(a, id)).columns.find((c: any) => c.id === col.id).settings.color).toBe('#784bd1');
  await expect.poll(() => page.locator('#colw').evaluate(e => e.textContent)).toContain('#784bd1');
  const cf = await full(a, (await boardByKey(a, 'cashflow')).id);
  expect(cf.columns.find((c: any) => c.title === 'Income').settings.color).toBe('#00c875');
});

test('date column option: Don\'t show in My Schedule / My Work', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'projects', 'Hide dates test');
  const f = await full(a, id);
  const pc = f.columns.find((c: any) => c.type === 'people'), dc = f.columns.find((c: any) => c.type === 'date');
  const me = (await (await a.get('/api/me')).json()).user.id;
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Hidden date thing' } })).json();
  await a.put(`/api/items/${iid}/values/${pc.id}`, { data: { value: [me] } });
  await a.put(`/api/items/${iid}/values/${dc.id}`, { data: { value: new Date().toISOString().slice(0, 10) } });
  const has = async () => (await (await a.get('/api/mywork')).json()).items.some((i: any) => i.item_id === iid);
  expect(await has()).toBe(true);
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('.tab', { hasText: 'Main table' }).click();
  await page.locator(`th[data-cw="${dc.id}"]`).hover();
  await page.locator(`th[data-cw="${dc.id}"] [data-a=colm]`).click();
  await page.locator('#pop [data-a=colnomw]').click();
  await expect(page.locator('#toast')).toContainText('no longer shows');
  expect(await has()).toBe(false);
});
