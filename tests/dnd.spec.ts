import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

test('drag a column header to reorder; drag a calendar entry to another day', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Drag and drop');
  let f = await full(a, id);
  let dc = f.columns.find((c: any) => c.type === 'date' && !c.is_subitem);
  if (!dc) dc = await (await a.post(`/api/boards/${id}/columns`, { data: { title: 'Date', type: 'date' } })).json();
  const m = new Date().toISOString().slice(0, 7);
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Shoot' } })).json();
  await a.put(`/api/items/${iid}/values/${dc.id}`, { data: { value: `${m}-10` } });
  f = await full(a, id);
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('.tab', { hasText: 'Main table' }).click();
  const heads = () => page.locator('th[data-cw]').evaluateAll(els => els.map(e => Number((e as HTMLElement).dataset.cw)));
  const before = await heads();
  const last = before[before.length - 1], first = before[0];
  await page.locator(`th[data-cw="${last}"]`).dragTo(page.locator(`th[data-cw="${first}"]`));
  await expect.poll(async () => (await heads())[0]).toBe(last);
  // calendar
  const views = (await full(a, id)).board.views;
  if (!views.some((v: any) => v.t === 'cal')) await a.patch(`/api/boards/${id}`, { data: { views: [...views, { n: 'Calendar', t: 'cal' }] } });
  await page.reload();
  await page.locator('.tab', { hasText: 'Calendar' }).first().click();
  await page.locator(`[data-ev="${iid}"]`).dragTo(page.locator(`.cal [data-d="${m}-12"]`));
  await expect.poll(async () => (await full(a, id)).items.find((i: any) => i.id === iid).values[dc.id]).toBe(`${m}-12`);
});

test('drag a row by its handle to another group (Undo toast); Move to board picker has a search', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const cm = (await (await a.get('/api/workspaces')).json()).workspaces.flatMap((w: any) => w.boards).find((b: any) => b.key === 'crm-leads');
  const f = await full(a, cm.id);
  const [g1, g2] = f.groups;
  const { id: r1 } = await (await a.post(`/api/boards/${cm.id}/items`, { data: { group_id: g1.id, name: 'Drag row one' } })).json();
  await a.post(`/api/boards/${cm.id}/items`, { data: { group_id: g2.id, name: 'Drag row two' } });
  await loginOk(page);
  await page.goto(`/#b${cm.id}`);
  await page.locator('.tab', { hasText: 'Main table' }).first().click();
  const row = page.locator(`tr[data-i="${r1}"]`);
  await row.hover();
  const h = await row.locator('.rdrag').boundingBox();
  const dst = await page.locator('tr[data-i]', { hasText: 'Drag row two' }).boundingBox();
  await page.mouse.move(h!.x + 3, h!.y + 3);
  await page.mouse.down();
  await page.mouse.move(h!.x + 3, h!.y + 30, { steps: 4 });
  await page.mouse.move(dst!.x + 40, dst!.y + dst!.height - 3, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await full(a, cm.id)).items.find((i: any) => i.id === r1).group_id).toBe(g2.id);
  await expect(page.locator('#toast [data-a=undo]')).toBeVisible();
  await page.locator('#toast [data-a=undo]').click();
  await expect.poll(async () => (await full(a, cm.id)).items.find((i: any) => i.id === r1).group_id).toBe(g1.id);
  // Move to board picker with search
  await page.locator(`tr[data-i="${r1}"]`).hover();
  await page.locator(`tr[data-i="${r1}"] [data-a=imenu]`).click();
  await page.locator('#pop [data-a=imoveb]').click();
  await expect(page.locator('#lsq')).toBeFocused();
  await page.locator('#lsq').fill('opport');
  await expect(page.locator('#pop [data-a=imovebok]:visible')).toHaveText(['Opportunities']);
});
