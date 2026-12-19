import { test, expect } from '@playwright/test';
import { loginOk, apiAs, full } from './helpers.js';

// "+ V2" next to a stage adds "<Stage> V2" + "Client Review and Adjustments" under the stage; next click V3
test('project board: + V2 adds the next version and a Client Review under the stage', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const ws = (await (await a.get('/api/workspaces')).json()).workspaces.flatMap((w: any) => w.boards);
  const b = ws.find((x: any) => x.name === 'Office move');
  const f0 = await full(a, b.id);
  const g = f0.groups.find((x: any) => x.name === 'Design');
  const st = f0.items.find((i: any) => i.group_id === g.id && i.name === 'Concept');
  await loginOk(page);
  await page.goto(`/#b${b.id}`);
  await page.locator('.tab', { hasText: 'Main table' }).click();
  const row = page.locator(`tr[data-i="${st.id}"]`);
  await row.hover();
  await expect(row.locator('[data-a=v2]')).toHaveText('+ V2');
  await row.locator('[data-a=v2]').click();
  await expect(page.locator('#toast')).toContainText(`${st.name} V2`);
  const order = async () => { const f = await full(a, b.id); return f.items.filter((i: any) => i.group_id === g.id && !i.parent_id).sort((x: any, y: any) => x.position - y.position).map((i: any) => i.name); };
  let names = await order();
  let k = names.indexOf(st.name);
  expect(names.slice(k + 1).indexOf(`${st.name} V2`)).toBeGreaterThanOrEqual(0);
  expect(names[names.indexOf(`${st.name} V2`) + 1]).toBe('Client Review and Adjustments');
  // V2 sits BELOW the stage's Client Review; the pill is visible without hover
  expect(names[names.indexOf(`${st.name} V2`) - 1]).toMatch(/client review/i);
  await page.mouse.move(0, 0);
  await expect(page.locator(`tr[data-i="${st.id}"] [data-a=v2]`)).toBeVisible();
  await page.locator(`tr[data-i="${st.id}"]`).hover();
  await expect(page.locator(`tr[data-i="${st.id}"] [data-a=v2]`)).toHaveText('+ V3');
  await page.locator(`tr[data-i="${st.id}"] [data-a=v2]`).click();
  await expect(page.locator('#toast')).toContainText(`${st.name} V3`);
  names = await order();
  expect(names.indexOf(`${st.name} V3`)).toBeGreaterThan(names.indexOf(`${st.name} V2`) + 1);
});
