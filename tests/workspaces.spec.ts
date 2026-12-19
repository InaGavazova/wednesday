import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard } from './helpers.js';

// admin adds a workspace (coloured square with the initial) and moves a board into it
test('admin adds a workspace and moves a board into it', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const bid = await newBoard(a, 'marketing', 'Studio X launch');
  await loginOk(page);
  await page.getByRole('button', { name: 'Workspace', exact: true }).click();
  await expect(page.locator('#lsq')).toBeFocused();
  await page.locator('#lsq').fill('mark');
  await expect(page.locator('#pop [data-a=wsgo]:visible')).toHaveCount(1);
  // pin toggles, Pinned section, sticky footer
  await page.locator('#lsq').fill('');
  await page.locator('#pop .wsr', { hasText: 'Sales' }).locator('[data-a=wspin]').click();
  await expect(page.locator('#pop .pop-sec').first()).toHaveText('Pinned workspaces');
  await expect(page.locator('#pop .wsr').first()).toContainText('Sales');
  await expect(page.locator('#pop .wsfoot [data-a=wsall]')).toBeVisible();
  await page.locator('#pop [data-a=wsadd]').click();
  // Add new workspace modal: name prefilled + selected, live letter preview, privacy
  await expect(page.locator('#wsn')).toHaveValue('New Workspace');
  await expect(page.locator('#wsprev')).toHaveText('N');
  await page.locator('#wsn').fill('Studio X');
  await expect(page.locator('#wsprev')).toHaveText('S');
  // emoji = a picker grid (no typing), with a tint behind it
  await page.locator('#wsprev').click();
  await expect(page.locator('#wsicp input[type=text]')).toHaveCount(0);
  await page.locator('#pop [data-a=wsemo][data-e="🚀"]').click();
  await expect(page.locator('#wsprev')).toHaveText('🚀');
  await page.locator('#pop [data-a=wsemo][data-e=""]').click();
  await expect(page.locator('#wsprev')).toHaveText('S');
  await page.locator('input[name=wspv][value=closed]').check();
  await expect(page.locator('#wspvh')).toContainText('Only invited members');
  await page.locator('#pop [data-a=wsaddok]').click();
  await expect(page.locator('#toast')).toContainText('Workspace "Studio X" created');
  await expect(page.locator('.wsbtn')).toContainText('Studio X');
  await expect(page.locator('.wsbtn .wsi2')).toHaveText('S');
  // move a board from Marketing into Studio X
  await page.goto(`/#b${bid}`);
  const row = page.locator(`.side .nrow[data-bid="${bid}"]`);
  await row.hover();
  await row.locator('[data-a=bmenu]').click();
  await page.locator('#pop [data-a=bmvws]').click();
  await page.locator('#lsq').fill('studio x');
  await page.locator('#pop [data-a=bmvwsok]:visible').click();
  await expect(page.locator('#toast')).toContainText('Board moved to Studio X');
  const ws = (await (await a.get('/api/workspaces')).json()).workspaces.find((w: any) => w.name === 'Studio X');
  expect(ws.boards.map((b: any) => b.id)).toContain(bid);
});

test('sidebar: board search filters boards and folders; the edge drags to resize', async ({ page }) => {
  await loginOk(page);
  await page.getByRole('button', { name: 'Workspace', exact: true }).click();
  await page.locator('#pop [data-a=wsgo]', { hasText: 'Sales' }).click();
  // header row: Workspace · ⋯ · 🔍 · « (the 🔍 opens the board search)
  await expect(page.locator('.sidehd')).toContainText('Workspace');
  await page.locator('.sidehd [data-a=sbqtg]').click();
  await expect(page.locator('#sbq')).toBeFocused();
  await page.locator('#sbq').fill('opport');
  await expect(page.locator('.side .nrow[data-fid]:visible')).toHaveCount(1);
  await expect(page.locator('.side .nrow[data-fid]:visible')).toContainText('Opportunities');
  await page.locator('#sbq').press('Escape');
  await expect(page.locator('.side .nrow[data-fid]:visible').first()).toBeVisible();
  const w0 = (await page.locator('.side').boundingBox())!.width;
  const g = (await page.locator('.sidegrip').boundingBox())!;
  await page.mouse.move(g.x + 3, g.y + 200);
  await page.mouse.down();
  await page.mouse.move(g.x + 83, g.y + 200, { steps: 5 });
  await page.mouse.up();
  expect((await page.locator('.side').boundingBox())!.width).toBeGreaterThan(w0 + 60);
});

// Admin > Workspaces: reorder by drag, rename, delete (only when empty)
test('Admin Workspaces: drag to reorder, rename, delete with confirmation; refuses while boards are inside', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const { id: wid } = await (await a.post('/api/workspaces', { data: { name: 'Temp WS', privacy: 'closed' } })).json();
  const bid = await newBoard(a, 'marketing', 'Temp WS board');
  await a.patch(`/api/boards/${bid}`, { data: { workspace_id: wid, folder_id: null } });
  await loginOk(page);
  await page.goto('/#pg-wspaces');
  const row = page.locator(`.wsadr[data-wsid="${wid}"]`);
  await expect(row).toBeVisible();
  // delete refuses while a board is inside
  await row.locator('[data-a=wsdel]').click();
  await page.locator('#pop [data-a=pcok]').click();
  await expect(page.locator('#toast')).toContainText('Move or archive the 1 board');
  // rename
  await row.locator('[data-wsf=name]').fill('Temp Space');
  await row.locator('[data-wsf=name]').press('Tab');
  await expect(page.locator('#toast')).toContainText('Saved');
  // drag it to the top
  const first = page.locator('.wsadr').first();
  await page.locator(`.wsadr[data-wsid="${wid}"] .rdrag`).dragTo(first);
  await expect.poll(async () => (await (await a.get('/api/workspaces')).json()).workspaces[0].id).toBe(wid);
  // archive the board, then delete the workspace; the archived board stays in Archive
  await a.patch(`/api/boards/${bid}`, { data: { archived: true } });
  await page.reload();
  await page.locator(`.wsadr[data-wsid="${wid}"] [data-a=wsdel]`).click();
  await page.locator('#pop [data-a=pcok]').click();
  await expect(page.locator('#toast')).toContainText('deleted');
  const ws = (await (await a.get('/api/workspaces')).json()).workspaces;
  expect(ws.some((w: any) => w.id === wid)).toBe(false);
  expect((await (await a.get('/api/archived-boards')).json()).boards.some((b: any) => b.id === bid)).toBe(true);
});
