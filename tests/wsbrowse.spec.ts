import { test, expect } from '@playwright/test';
import { loginOk, apiAs } from './helpers.js';

// Browse all workspaces: ⋯ Edit (name, icon, colour, privacy) and Delete (same guard)
test('Browse all workspaces: ⋯ Edit and Delete', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const { id: wid } = await (await a.post('/api/workspaces', { data: { name: 'Browse WS', privacy: 'open' } })).json();
  await loginOk(page);
  await page.goto('/#pg-wsall');
  const card = page.locator('.wscard', { hasText: 'Browse WS' });
  await card.locator('[data-a=wscmenu]').click();
  await page.locator('#pop [data-a=wsedit]').click();
  await expect(page.locator('#pop input[name=wspv][value=open]')).toBeChecked();
  await page.locator('#wsn').fill('Browse Space');
  await page.locator('#wsprev').click();
  await page.locator('#pop [data-a=wsemo][data-e="🎨"]').click();
  await page.locator('#pop input[name=wspv][value=closed]').check();
  await page.locator('#pop [data-a=wseditok]').click();
  await expect(page.locator('#toast')).toContainText('Workspace saved');
  const w = (await (await a.get('/api/workspaces')).json()).workspaces.find((x: any) => x.id === wid);
  expect(w).toMatchObject({ name: 'Browse Space', emoji: '🎨', privacy: 'closed' });
  await page.locator('.wscard', { hasText: 'Browse Space' }).locator('[data-a=wscmenu]').click();
  await page.locator('#pop [data-a=wsdel]').click();
  await page.locator('#pop [data-a=pcok]').click();
  await expect(page.locator('#toast')).toContainText('deleted');
  expect((await (await a.get('/api/workspaces')).json()).workspaces.some((x: any) => x.id === wid)).toBe(false);
});
