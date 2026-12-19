import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

// updates bubble in its own cell; no breadcrumb in the drawer; notifications with avatar + Mark all as read
test('bubble cell, drawer without breadcrumb, notifications with avatar and Mark all as read', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const m = await apiAs(baseURL!, 'member@test.local', 'member-pass-1');
  const id = await newBoard(a, 'marketing', 'Bubble test');
  const f = await full(a, id);
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Row one' } })).json();
  // the member tags the admin on a Team board everyone can see
  const op = (await (await a.get('/api/workspaces')).json()).workspaces.flatMap((w: any) => w.boards).find((b: any) => b.key === 'hub');
  const fo = await full(a, op.id);
  const { id: oid } = await (await a.post(`/api/boards/${op.id}/items`, { data: { group_id: fo.groups[0].id, name: 'Tag me' } })).json();
  await (await a.post('/api/notifications/read-all')).json();
  expect((await m.post(`/api/items/${oid}/updates`, { data: { body: '@Test Admin please look' } })).ok()).toBe(true);
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('.tab', { hasText: 'Main table' }).first().click();
  const cell = page.locator(`tr[data-i="${iid}"] td.upc [data-a=upd]`);
  await expect(cell).toHaveAttribute('title', 'Write a new update');
  const bx = await cell.locator('svg').boundingBox();
  expect(bx!.width).toBeGreaterThanOrEqual(19);
  await cell.click();
  await expect(page.locator('#drawer .dttl')).toContainText('Row one');
  await expect(page.locator('#drawer .dttl small')).toHaveCount(0);
  await page.locator('[data-a=updx]').click();
  expect((await (await a.get('/api/notifications')).json()).unread).toBeGreaterThan(0);
  await page.locator('[data-a=bell]').click();
  await expect(page.locator('#pop .nrow').first().locator('.av')).toBeVisible();
  await expect(page.locator('#pop .nrow').first().locator('.av')).not.toHaveClass(/nbot/);
  await page.locator('#pop [data-a=nall]').click();
  await expect.poll(async () => (await (await a.get('/api/notifications')).json()).unread).toBe(0);
});
