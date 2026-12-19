import { test, expect, type Page } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

const geo = (page: Page, cell: string) => page.evaluate(sel => {
  const c = document.querySelector(sel)!, p = document.querySelector('#pop')!, ls = [...p.querySelectorAll('.lblk')];
  const r = c.getBoundingClientRect(), q = p.getBoundingClientRect(), l = ls.map(x => x.getBoundingClientRect());
  return { cw: r.width, lw: l.map(x => x.width), dx: q.left + q.width / 2 - r.left - r.width / 2, edge: l[0].left - r.left, below: q.top - r.bottom, above: r.top - q.bottom, top: q.top, bottom: innerHeight - q.bottom, left: q.left, right: innerWidth - q.right,
    cut: ls.some(x => x.scrollWidth > x.clientWidth), lh: l[0].height, gap: l[1].top - l[0].bottom, lf: getComputedStyle(ls[0]).fontSize, cf: getComputedStyle(c).fontSize, fw: getComputedStyle(ls[0]).fontWeight };
}, cell);

test('status popup: labels as wide as the column, centred on the cell, same font; flips and clamps', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Label popup');
  const mk = async (title: string, names: string[]) => {
    const { id: cid } = await (await a.post(`/api/boards/${id}/columns`, { data: { title, type: 'status' } })).json();
    await a.patch(`/api/columns/${cid}`, { data: { settings: { labels: names.map((label, i) => ({ id: i + 1, label, color: '#00c875' })) } } });
    return cid as number;
  };
  const A = await mk('Plain', ['Done', 'Working on it', 'Stuck']), B = await mk('Long', ['Done', 'We are working on it', 'Waiting for clarification']);
  const many = await mk('Many', Array.from({ length: 30 }, (_, i) => `Label ${i + 1}`)), narrow = await mk('Narrow', ['Done', 'Waiting for clarification']);
  await a.patch(`/api/columns/${narrow}`, { data: { width: 70 } });
  const F = await full(a, id);
  const items: number[] = [];
  for (let i = 0; i < 14; i++) items.push((await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Row ' + i } })).json()).id);
  await page.setViewportSize({ width: 1900, height: 800 });
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('table.bt').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  const open = async (item: number, col: number) => { const s = `tr[data-i="${item}"] td[data-c="${col}"]`; await page.locator(s).click(); await expect(page.locator('#pop .lblocks')).toBeVisible(); return geo(page, s); };
  for (const c of [A, B]) {
    const g = await open(items[0], c);
    for (const w of g.lw) expect(Math.abs(w - g.cw)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.dx)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.edge)).toBeLessThanOrEqual(1);
    expect(g.below).toBeCloseTo(4, 0);
    expect(g.cut).toBe(false);
    expect([g.lf, g.fw, g.lh, Math.round(g.gap)]).toEqual([g.cf, '500', 32, 8]);
    await expect(page.locator('#pop')).toContainText('Edit Labels');
    await page.keyboard.press('Escape');
  }
  // near the bottom: above the cell
  const low = await open(items[13], B);
  expect(low.above).toBeCloseTo(4, 0);
  expect(Math.abs(low.dx)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  // a very long list stays on the screen
  const lots = await open(items[0], many);
  expect(Math.min(lots.top, lots.bottom, lots.left, lots.right)).toBeGreaterThanOrEqual(7);
  expect(Math.abs(lots.lw[0] - lots.cw)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  // a column dragged narrower than its labels: they are still readable in the popup
  const n = await open(items[0], narrow);
  expect(n.cw).toBeCloseTo(70, 0);
  expect(n.cut).toBe(false);
  expect(Math.abs(n.dx)).toBeLessThanOrEqual(1);
  // picking still works
  await page.locator('#pop .lblk', { hasText: 'Waiting for clarification' }).click();
  await expect.poll(async () => (await full(a, id)).items.find((x: any) => x.id === items[0]).values[narrow]).toBe(2);
});

test('My work status popup: centred, at most 220px labels, same font as the cell', async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 900 });
  await loginOk(page);
  const s = '.mwt td.st[data-a=mwst]';
  await page.locator(s).first().click();
  await expect(page.locator('#pop .lblocks')).toBeVisible();
  const g = await geo(page, s);
  expect(Math.max(...g.lw)).toBeLessThanOrEqual(221);
  expect(Math.abs(g.dx)).toBeLessThanOrEqual(1);
  expect(g.cut).toBe(false);
  expect(g.lf).toBe(g.cf);
});
