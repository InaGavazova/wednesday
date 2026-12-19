import { test, expect, type Page } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

// columns must line up from one group to the next
const spread = (page: Page, table: string) => page.locator(table).evaluateAll(ts => {
  const edges = ts.map(t => [...t.querySelectorAll(':scope > thead th')].map(th => th.getBoundingClientRect().left));
  return Math.max(0, ...edges.flatMap(e => e.map((x, i) => Math.abs(x - edges[0][i]))), ...edges.map(e => e.length === edges[0].length ? 0 : 9999));
});
const drag = async (page: Page, sel: string, dx: number) => {
  const b = (await page.locator(sel).first().boundingBox())!;
  await page.mouse.move(b.x + 3, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x + 3 + dx, b.y + 10, { steps: 5 }); await page.mouse.up();
};

test('every board: header edges are the same in all groups', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const a = await apiAs(baseURL!);
  await loginOk(page);
  const boards = (await (await a.get('/api/workspaces')).json()).workspaces.flatMap((w: any) => w.boards).filter((b: any) => b.kind === 'board');
  const bad: string[] = [];
  let checked = 0;
  for (const b of boards) {
    const F = await full(a, b.id);
    if (F.groups.length < 2) continue;
    await page.goto(`/#b${b.id}`);
    await expect(page.locator('h1')).toContainText(b.name);
    if (await page.locator('table.bt').count() < 2) continue;
    checked++;
    const d = await spread(page, 'table.bt');
    if (d > 1) bad.push(`${b.name}: ${d}`);
  }
  expect(bad).toEqual([]);
  expect(checked).toBeGreaterThan(3);
});

test('long names and different content keep the columns aligned; a resize applies to every group and is saved', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Align test');
  await a.post(`/api/boards/${id}/groups`, { data: { name: 'Second' } });
  await a.post(`/api/boards/${id}/columns`, { data: { title: 'A very long column title that does not fit', type: 'text' } });
  let F = await full(a, id);
  expect(F.groups.length).toBeGreaterThan(1);
  const { id: p1 } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'A long item name '.repeat(12) } })).json();
  const { id: p2 } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[1].id, name: 'Short' } })).json();
  await a.post(`/api/boards/${id}/items`, { data: { parent_id: p1, name: 'A long subitem name '.repeat(12) } });
  await a.post(`/api/boards/${id}/items`, { data: { parent_id: p2, name: 'Sub' } });
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await expect(page.locator('table.bt')).toHaveCount(F.groups.length);
  const name = page.locator('table.bt > thead th.nm');
  // a wide screen does not stretch the columns: the free space goes after the last one
  await page.setViewportSize({ width: 2200, height: 900 });
  expect((await name.first().boundingBox())!.width).toBeCloseTo(340, 0);
  await page.setViewportSize({ width: 1280, height: 800 });
  expect((await name.first().boundingBox())!.width).toBeCloseTo(340, 0);
  expect((await page.locator('table.bt > thead th.upc').first().boundingBox())!.width).toBeCloseTo(44, 0);
  expect(await spread(page, 'table.bt')).toBeLessThanOrEqual(1);
  // rows follow the header, the sum / add rows included
  for (const i of [p1, p2]) await page.locator(`tr[data-i="${i}"] [data-a=subtg]`).click();
  await expect(page.locator('table.subtable')).toHaveCount(2);
  expect(await spread(page, 'table.subtable')).toBeLessThanOrEqual(1);
  expect(await spread(page, 'table.bt')).toBeLessThanOrEqual(1);
  // the item column
  await drag(page, 'table.bt > thead th.nm .rz', 100);
  for (const n of await name.all()) expect((await n.boundingBox())!.width).toBeGreaterThan(425);
  await expect.poll(async () => (await full(a, id)).board.meta.name_width).toBeGreaterThan(425);
  // any other column, from the second group
  const c = F.columns.find((x: any) => !x.is_subitem);
  await drag(page, `section.grp:nth-of-type(2) th[data-cw="${c.id}"] .rz`, 60);
  await expect.poll(async () => (await full(a, id)).columns.find((x: any) => x.id === c.id).width).toBeGreaterThan(185);
  expect(await spread(page, 'table.bt')).toBeLessThanOrEqual(1);
  await page.reload();
  await expect(name.first()).toBeVisible();
  expect((await name.first().boundingBox())!.width).toBeGreaterThan(425);
  expect((await page.locator(`table.bt > thead th[data-cw="${c.id}"]`).first().boundingBox())!.width).toBeGreaterThan(185);
  expect(await spread(page, 'table.bt')).toBeLessThanOrEqual(1);
});

test('My work: the sections line up, also after a resize', async ({ page }) => {
  await loginOk(page);
  await page.locator('.mwt').first().waitFor();
  expect(await spread(page, '.mwt')).toBeLessThanOrEqual(1);
  await drag(page, '.mwt .mwrz', 60);
  expect(await spread(page, '.mwt')).toBeLessThanOrEqual(1);
});

test('status columns fit their longest label until someone resizes them', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Label width');
  const mk = async (title: string, type: string, settings: any) => {
    const { id: cid } = await (await a.post(`/api/boards/${id}/columns`, { data: { title, type } })).json();
    await a.patch(`/api/columns/${cid}`, { data: { settings } });
    return cid as number;
  };
  const lab = (label: string) => ({ labels: [{ id: 1, label, color: '#00c875' }] });
  const short = await mk('Short', 'status', lab('Done')), long = await mk('Long', 'status', lab('We are working on it')), huge = await mk('Huge', 'status', lab('A very very long status label that goes on'));
  const dd = await mk('Drop', 'dropdown', { options: [{ id: 1, label: 'Waiting for client' }] });
  const F = await full(a, id);
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Row' } })).json();
  await a.put(`/api/items/${iid}/values/${long}`, { data: { value: 1 } });
  await a.put(`/api/items/${iid}/values/${dd}`, { data: { value: [1] } });
  await page.setViewportSize({ width: 2000, height: 800 });
  await loginOk(page);
  await page.goto(`/#b${id}`);
  const th = (c: number) => page.locator(`table.bt th[data-cw="${c}"]`).first();
  const w = async (c: number) => Math.round((await th(c).boundingBox())!.width);
  await expect(th(long)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await w(short)).toBe(140);
  expect(await w(huge)).toBe(220);
  expect(await w(long)).toBeGreaterThan(150);
  expect(await w(long)).toBeLessThan(220);
  for (const sel of [`tr[data-i="${iid}"] td[data-c="${long}"]`, `tr[data-i="${iid}"] td[data-c="${dd}"]`, `tr[data-i="${iid}"] td[data-c="${dd}"] .chip`])
    expect(await page.locator(sel).evaluate(e => e.scrollWidth - e.clientWidth), sel).toBeLessThanOrEqual(0);
  const l0 = await w(long);
  await drag(page, `table.bt th[data-cw="${long}"] .rz`, -40);
  await expect.poll(() => w(long)).toBeLessThan(l0 - 30);
  await expect.poll(async () => (await full(a, id)).columns.find((c: any) => c.id === long).width).toBeLessThan(l0 - 30);
  const l1 = await w(long);
  await page.reload();
  await expect(th(long)).toBeVisible();
  expect(await w(long)).toBe(l1);
});
