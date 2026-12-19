import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

test('empty updates and files panes show the mark; gone after the first update', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Empty pane');
  const f = await full(a, id);
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Quiet' } })).json();
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator(`tr[data-i="${iid}"] [data-a=upd]`).click();
  const e = page.locator('#drawer .uempty'), mark = e.locator('img');
  await expect(e.locator('b')).toHaveText('Start the conversation');
  expect(await e.locator('p').evaluate(p => p.textContent)).toBe('Write the first update or tag a teammate with\u00a0@');
  await expect(mark).toHaveAttribute('src', '/brand/mark.svg');
  await expect.poll(() => mark.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  const b = (await mark.boundingBox())!, t = (await e.locator('b').boundingBox())!;
  expect(b.height).toBe(64);
  expect(Math.round(t.y - b.y - b.height)).toBe(18);
  await page.locator('#drawer [data-a=dtab][data-k=files]').click();
  await expect(e.locator('b')).toHaveText('No files yet');
  await page.locator('#drawer [data-a=dtab][data-k=updates]').click();
  await a.post(`/api/items/${iid}/updates`, { data: { body: 'Hello' } });
  await page.reload();
  await page.locator(`tr[data-i="${iid}"] [data-a=upd]`).click();
  await expect(page.locator('#drawer .up')).toHaveCount(1);
  await expect(e).toHaveCount(0);
});
