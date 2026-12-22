import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

// Users fits 1280, titles without a full stop, one-line rows with an ellipsis, line icons
test('Users table fits at 1280; actions in the ⋯ menu; no full stop in titles', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loginOk(page);
  await page.goto('/#pg-users');
  await expect(page.locator('h1')).toHaveText('Users');
  const fit = await page.locator('[data-testid=users-table]').evaluate(t => { const w = t.closest('.tw') as HTMLElement; return { sw: w.scrollWidth, cw: w.clientWidth }; });
  expect(fit.sw).toBeLessThanOrEqual(fit.cw + 1);
  const more = page.locator('[data-testid=users-table] [data-a=umenu]').first();
  await expect(more).toBeInViewport();
  await more.click();
  await expect(page.locator('#pop [data-a=pwreset]')).toBeVisible();
  await expect(page.locator('#pop [data-a=go][data-id=pg-perms]')).toBeVisible();
  // avatar and name 8px apart
  const gap = await page.locator('table.users .uname').first().evaluate(e => getComputedStyle(e).columnGap);
  expect(gap).toBe('8px');
});

test('a long item name stays on one line with an ellipsis and a tooltip', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Ellipsis test');
  const f = await full(a, id);
  const long = 'Client Management with a very long name that would wrap onto two lines in the item column';
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: long } })).json();
  const { id: sid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Short' } })).json();
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('.tab', { hasText: 'Main table' }).first().click();
  const nm = page.locator(`tr[data-i="${iid}"] [data-f=name]`);
  await expect(nm).toHaveAttribute('title', long);
  const h1 = (await page.locator(`tr[data-i="${iid}"]`).boundingBox())!.height, h2 = (await page.locator(`tr[data-i="${sid}"]`).boundingBox())!.height;
  expect(Math.abs(h1 - h2)).toBeLessThan(2);
  // every row 38px on Client Management
  const cm = (await (await a.get('/api/workspaces')).json()).workspaces.flatMap((w: any) => w.boards).find((b: any) => b.key === 'clients');
  await page.goto(`/#b${cm.id}`);
  await page.locator('.tab').first().click();
  const hs = await page.locator('tr[data-i]').evaluateAll(rs => rs.slice(0, 30).map(r => Math.round(r.getBoundingClientRect().height)));
  expect(new Set(hs).size).toBeLessThanOrEqual(1);
  expect(hs[0]).toBe(38);
  const others = await page.locator('section.grp tr.add, section.grp tr.sum, section.grp thead tr').evaluateAll(rs => rs.map(r => Math.round(r.getBoundingClientRect().height)));
  expect([...new Set(others)]).toEqual([38]);
  expect(await page.locator('tr[data-i] [data-f=name]').first().evaluate(e => { const c = getComputedStyle(e); return c.fontSize + ' ' + c.fontWeight; })).toBe('13.5px 500');
  expect((await page.locator('tr[data-i] input.rsel').first().boundingBox())!.width).toBe(15);
  const navs = await page.locator('.side .nrow .nav').evaluateAll(ns => ns.map(n => Math.round(n.getBoundingClientRect().height)));
  expect([...new Set(navs)]).toEqual([34]);
  // plural of the item word on Client Management (term "client")
  const counts = await page.locator('section.grp h3 small').allTextContents();
  expect(counts.some(c => /^\d+ clients?$/.test(c.trim()))).toBe(true);
  // switcher footer uses line icons
  await page.locator('.wsbtn').click();
  await expect(page.locator('#pop [data-a=wsall] svg.lic')).toHaveCount(1);
});

test('My work: every row and header 38px with 13.5px text', async ({ page }) => {
  await loginOk(page);
  await page.goto('/#pg-mywork');
  await page.locator('.mwt tbody tr').first().waitFor();
  await page.evaluate(() => document.fonts.ready); // the rows settle once the font is in (slow under load)
  const heights = () => page.locator('.mwt tr').evaluateAll(rs => rs.map(r => Math.round(r.getBoundingClientRect().height * 10) / 10));
  // the first row of a collapsed-border table can carry half a border more
  await expect.poll(async () => { const hs = await heights(); return Math.max(...hs) - Math.min(...hs) <= 1 && Math.round(Math.min(...hs)) === 38 ? 'ok' : JSON.stringify(hs); }).toBe('ok');
  expect(await page.locator('.mwt td.nm').first().evaluate(e => getComputedStyle(e).fontSize)).toBe('13.5px');
});
