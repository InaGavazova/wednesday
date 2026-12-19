import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full, userId } from './helpers.js';

// every cell is one line, cut with "…", with the full value in a tooltip
test('every cell type: one line, ellipsis, full value in the title', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Clip test');
  const F = await full(a, id);
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Row' } })).json();
  const me = await userId(a, 'admin@test.local');
  const long = 'Example Bakery product pages for the spring launch campaign';
  const cols: [string, any, any, string][] = [
    ['text', long, {}, long], ['long_text', long + '\nsecond line', {}, long + '\nsecond line'], ['email', 'a.very.long.address@long-company-name.example.com', {}, 'a.very.long.address@long-company-name.example.com'],
    ['link', { url: 'https://example.com/x', text: long }, {}, `${long} (https://example.com/x)`],
    ['numbers', 123456789012345, { unit: ' standard units', unit_after: true }, '123,456,789,012,345 standard units'],
    ['dropdown', [1, 2], { options: [{ id: 1, label: long }, { id: 2, label: 'Second' }] }, `${long}, Second`],
    ['people', [me], {}, 'Test Admin'],
  ];
  const ids: number[] = [];
  for (const [type, value, settings] of cols) {
    const { id: cid } = await (await a.post(`/api/boards/${id}/columns`, { data: { title: type, type } })).json();
    await a.patch(`/api/columns/${cid}`, { data: { settings } });
    expect((await a.put(`/api/items/${iid}/values/${cid}`, { data: { value } })).ok(), type).toBe(true);
    ids.push(cid);
  }
  await loginOk(page);
  await page.goto(`/#b${id}`);
  const row = page.locator(`tr[data-i="${iid}"]`);
  await expect(row).toBeVisible();
  // per cell: height of its content, so a failure names the cell that makes the row taller
  const tall = await row.locator('td').evaluateAll(ts => ts.map(td => { const r = document.createRange(); r.selectNodeContents(td); return `${td.getAttribute('title') ?? td.className}: ${Math.round(r.getBoundingClientRect().height)} pad ${getComputedStyle(td).padding}`; }));
  expect(Math.round((await row.boundingBox())!.height), tall.join('\n')).toBe(38);
  for (const [i, [type, , , tip]] of cols.entries()) {
    const td = row.locator(`td[data-c="${ids[i]}"]`);
    await expect(td, type).toHaveAttribute('title', tip);
    if (type === 'people') continue;
    if (type === 'long_text') { // several lines: the first one, clamped
      const ml = td.locator('.ml');
      expect(await ml.evaluate(e => getComputedStyle(e).webkitLineClamp)).toBe('1');
      expect((await ml.boundingBox())!.height).toBeLessThan(26);
      continue;
    }
    // whatever is cut is cut by an element with an ellipsis, and nothing is cut without one
    const r = await td.evaluate(el => [el, ...el.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => { const s = getComputedStyle(e); return `${s.textOverflow} ${s.whiteSpace} ${s.overflowX}`; }));
    expect(r.length, type).toBeGreaterThan(0);
    for (const x of r) expect(x, type).toMatch(/^ellipsis (nowrap|pre) hidden$/); // Chrome reports nowrap as pre on plaintext-only fields
  }
  // the sum row too
  expect(Math.round((await page.locator('tr.sum').first().boundingBox())!.height)).toBe(38);
  await expect(page.locator('tr.sum td.sumc b').last()).toHaveAttribute('title', '123,456,789,012,345 standard units');
  // opening and leaving a multi-line text does not change it
  const lt = row.locator(`td[data-c="${ids[1]}"] [data-f=txt]`);
  await lt.click();
  await lt.blur();
  expect((await full(a, id)).items.find((x: any) => x.id === iid).values[ids[1]]).toBe(long + '\nsecond line');
  // editing still works and the tooltip follows
  const t = row.locator(`td[data-c="${ids[0]}"] [data-f=txt]`);
  await t.fill('New value that is also far too long for the cell');
  await t.press('Enter');
  await expect.poll(async () => (await full(a, id)).items.find((x: any) => x.id === iid).values[ids[0]]).toBe('New value that is also far too long for the cell');
  await expect(row.locator(`td[data-c="${ids[0]}"]`)).toHaveAttribute('title', 'New value that is also far too long for the cell');
});
