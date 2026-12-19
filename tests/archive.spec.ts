import { test, expect } from '@playwright/test';
import { loginOk, apiAs } from './helpers.js';

// Archive search, project card inside Archive with the folder link, Open under Archive, Restore to its folder
test('archive: search, card with the project folder, Open stays under Archive, Restore to the original folder', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const all = (await (await a.get('/api/workspaces')).json()).workspaces.flatMap((w: any) => w.boards);
  const b = all.find((x: any) => x.name.startsWith('1002 |'));
  await a.patch(`/api/boards/${b.id}`, { data: { meta: { project: { ...(await (await a.get(`/api/boards/${b.id}/full`)).json()).board.meta.project, folder: 'files.example.com/abc' } } } });
  const folder0 = (await (await a.get('/api/workspaces')).json()).workspaces.flatMap((w: any) => w.boards).find((x: any) => x.id === b.id).folder_id;
  await a.patch(`/api/boards/${b.id}`, { data: { archived: true } });
  await loginOk(page);
  await page.goto('/#pg-archive');
  await page.locator('#arq').fill('sample');
  await expect(page.locator('.archcard:visible')).toHaveCount(1);
  await page.locator('#arq').fill('zzzz');
  await expect(page.locator('.archcard:visible')).toHaveCount(0);
  await page.locator('#arq').fill('');
  await page.locator('.archcard', { hasText: '1002' }).locator('b').click();
  await expect(page.locator('.hubdlg h2')).toContainText('1002');
  await expect(page.locator('.hubdlg a', { hasText: 'Project folder' })).toHaveAttribute('href', 'https://files.example.com/abc');
  await page.locator('.hubdlg [data-a=gob]').click();
  await expect(page.locator('.archbar')).toBeVisible();
  await expect(page.locator('.wsbtn')).toContainText('Archive');
  await page.locator('.archbar [data-a=unarch]').click();
  await expect(page.locator('#toast')).toContainText('Restored to');
  const after = (await (await a.get('/api/workspaces')).json()).workspaces.flatMap((w: any) => w.boards).find((x: any) => x.id === b.id);
  expect(after.folder_id).toBe(folder0);
});
