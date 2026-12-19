import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

test('Save as template from the board menu, create from it, manage it on the Templates page', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Launch plan');
  const f = await full(a, id);
  for (const n of ['Brief', 'Kick-off']) await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: n } });
  await loginOk(page);
  await page.goto(`/#b${id}`);
  const row = page.locator(`.side .nrow[data-bid="${id}"]`);
  await row.hover();
  await row.locator('[data-a=bmenu]').click();
  await page.locator('#pop [data-a=btpl]').click();
  await page.locator('#pin').fill('Launch template');
  await page.locator('#pop [data-a=pinok]').click();
  await expect(page.locator('#toast')).toContainText('Saved as template');
  // not a board in the sidebar, but under Create from template
  await expect(page.locator('.side .nav', { hasText: 'Launch template' })).toHaveCount(0);
  await page.locator('.side [data-a=cmkt]').click();
  await page.locator('#pop .gch', { hasText: 'Launch template' }).click();
  await page.locator('#mkn').fill('Launch Q1');
  await page.locator('#pop [data-a=mkok]').click();
  await expect(page.locator('h1')).toContainText('Launch Q1');
  await expect(page.locator('tr[data-i] [data-f=name]')).toHaveText(['Brief', 'Kick-off']);
  // the new board is at the top of its folder
  const ws = (await (await a.get('/api/workspaces')).json()).workspaces.find((w: any) => w.boards.some((b: any) => b.name === 'Launch Q1'));
  const q1 = ws.boards.find((b: any) => b.name === 'Launch Q1');
  const same = ws.boards.filter((b: any) => (b.folder_id ?? null) === (q1.folder_id ?? null)).sort((x: any, y: any) => x.position - y.position);
  expect(same[0].name).toBe('Launch Q1');
  // admin Templates page: move to Marketing, then delete
  await page.goto('/#pg-templates');
  const tr = page.getByTestId('tpl-table').locator('tr', { hasText: 'Launch template' });
  await tr.getByRole('button', { name: 'Workspace of Launch template' }).click();
  await page.locator('#pop button', { hasText: 'Marketing' }).click();
  await expect(page.locator('#toast')).toContainText('Template moved');
  const { templates } = await (await a.get('/api/templates')).json();
  expect(templates.find((t: any) => t.name === 'Launch template').workspace).toMatch(/Marketing/);
  await tr.locator('[data-a=tpldel]').click();
  await page.locator('#pop button', { hasText: /^Delete$/ }).click();
  await expect(page.getByTestId('tpl-table')).not.toContainText('Launch template');
});
