import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

test('Columns: drag the header edge to resize; the width is saved', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Resize test');
  const f = await full(a, id);
  await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Row' } });
  const c = f.columns[0];
  await loginOk(page);
  await page.goto(`/#b${id}`);
  const th = page.locator(`th[data-cw="${c.id}"]`).first();
  const w0 = (await th.boundingBox())!.width;
  const hb = (await th.locator('.rz').boundingBox())!;
  await page.mouse.move(hb.x + 3, hb.y + 10);
  await page.mouse.down();
  await page.mouse.move(hb.x + 120, hb.y + 10, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await th.boundingBox())!.width).toBeGreaterThan(w0 + 80);
  await expect.poll(async () => (await full(a, id)).columns.find((x: any) => x.id === c.id).width).toBeGreaterThan(w0 + 80);
  await page.reload();
  expect((await page.locator(`th[data-cw="${c.id}"]`).first().boundingBox())!.width).toBeGreaterThan(w0 + 80);
});
