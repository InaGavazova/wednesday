import { test, expect } from '@playwright/test';
import { loginOk, apiAs, newBoard, full } from './helpers.js';

test('date filter "is between" and Save as new view; group colour square', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Between filter');
  const f = await full(a, id);
  let dc = f.columns.find((c: any) => c.type === 'date' && !c.is_subitem);
  if (!dc) dc = await (await a.post(`/api/boards/${id}/columns`, { data: { title: 'Date', type: 'date' } })).json();
  for (const [n, d] of [['Jan 5', '2027-01-05'], ['Jan 28', '2027-01-28'], ['Feb 3', '2027-02-03']]) {
    const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: n } })).json();
    await a.put(`/api/items/${iid}/values/${dc.id}`, { data: { value: d } });
  }
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('.tab', { hasText: 'Main table' }).click();
  await page.locator('[data-a=fquick]').click();
  await page.locator(`#pop [data-a=fcol][data-fc="${dc.id}"]`).click();
  // our calendar, not the native date input
  await page.locator('#pop [data-a=fcal][data-op=between]').click();
  for (let k = 0; k < 24 && !(await page.locator('#pop [data-a=dpd][data-d="2027-01-01"]').count()); k++) await page.locator('#pop [data-a=dpm][data-d="1"]').click();
  await page.locator('#pop [data-a=dpd][data-d="2027-01-01"]').click();
  await page.locator('#pop [data-a=dpd][data-d="2027-01-31"]').click();
  await expect(page.locator('tr[data-i] [data-f=name]')).toHaveText(['Jan 5', 'Jan 28']);
  await expect(page.locator('.fchip')).toContainText('is between');
  await page.locator('[data-a=fsave]').click();
  await page.locator('#pin').fill('January');
  await page.locator('#pop [data-a=pinok]').click();
  await expect(page.locator('#toast')).toContainText('View "January" saved');
  await expect(page.locator('.tab.on, .tab[aria-selected=true]').first()).toContainText('January');
  await expect(page.locator('tr[data-i] [data-f=name]')).toHaveText(['Jan 5', 'Jan 28']);
  const views = (await full(a, id)).board.views;
  expect(views.find((v: any) => v.n === 'January').filters[0].op).toBe('between');
  expect(views.find((v: any) => v.n === 'Main table').filters ?? []).toEqual([]);
  // group colour square
  const g = f.groups[0].id;
  // the square shows only while renaming the group
  await expect(page.locator(`.gsq[data-g="${g}"]`)).toBeHidden();
  await page.locator(`section.grp[data-g="${g}"] h3 [contenteditable]`).first().click();
  await expect(page.locator(`.gsq[data-g="${g}"]`)).toBeVisible();
  await page.locator(`.gsq[data-g="${g}"]`).click();
  await page.locator('#pop .gsw[data-col="#ff642e"]').click();
  await expect.poll(async () => (await full(a, id)).groups.find((x: any) => x.id === g).color).toBe('#ff642e');
});

// toolbar (New item split, Search, Person, Filter split, Sort, Hide) and the Advanced filters panel
test('Advanced filters: Where / Or rows, between dates, live count, group, Clear all; Sort and Hide', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Advanced filter');
  const f = await full(a, id);
  const dc = await (await a.post(`/api/boards/${id}/columns`, { data: { title: 'When', type: 'date' } })).json();
  const nc = await (await a.post(`/api/boards/${id}/columns`, { data: { title: 'Hours', type: 'numbers' } })).json();
  for (const [n, d, h] of [['Alpha', '2027-01-05', 3], ['Beta', '2027-01-28', 9], ['Gamma', '2027-02-03', 1]] as const) {
    const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: n } })).json();
    await a.put(`/api/items/${iid}/values/${dc.id}`, { data: { value: d } });
    await a.put(`/api/items/${iid}/values/${nc.id}`, { data: { value: h } });
  }
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('.tab', { hasText: 'Main table' }).click();
  await page.locator('[data-a=newmenu]').click();
  await expect(page.locator('#pop [data-a=gadd]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('[data-a=fadd]').click();
  await expect(page.locator('#pop .afh')).toContainText('Advanced filters');
  await expect(page.locator('#pop .afh')).toContainText('Showing all 3 items');
  await expect(page.locator('#pop .afw').first()).toHaveText('Where');
  await page.locator('#pop [data-afp="0"][data-k=col]').selectOption(String(dc.id));
  await expect(page.locator('#pop [data-afp="0"][data-k=op]')).toHaveValue('between');
  await expect(page.locator('#pop input[type=date]')).toHaveCount(0);
  await expect(page.locator('#pop [data-a=afcal][data-k=val2]')).toContainText('Pick a date');
  await page.locator('#pop [data-a=afcal][data-k=val]').click();
  for (let k = 0; k < 24 && !(await page.locator('#pop [data-a=afday][data-d="2027-01-01"]').count()); k++) await page.locator('#pop [data-a=afcalm][data-d="1"]').click();
  await page.locator('#pop [data-a=afday][data-d="2027-01-01"]').click();
  await expect(page.locator('#pop [data-a=afcal][data-k=val]')).toContainText('Jan 1, 2027');
  await page.locator('#pop [data-a=afcal][data-k=val2]').click();
  await page.locator('#pop [data-a=afday][data-d="2027-01-31"]').click();
  await expect(page.locator('#pop .afh')).toContainText('Showing 2 of 3 items');
  await expect(page.locator('tr[data-i] [data-f=name]')).toHaveText(['Alpha', 'Beta']);
  await expect(page.locator('.tbf')).toHaveClass(/on/);
  // second row with Or: Hours > 5
  await page.locator('#pop .afadd [data-a=afadd]').click();
  await page.locator('#pop [data-afm=""]').selectOption('or');
  await page.locator('#pop [data-afp="1"][data-k=col]').selectOption(String(nc.id));
  await page.locator('#pop [data-afp="1"][data-k=op]').selectOption('gt');
  await page.locator('#pop [data-afp="1"][data-k=val]').fill('5');
  await page.locator('#pop [data-afp="1"][data-k=val]').press('Tab');
  await expect(page.locator('#pop .afh')).toContainText('Showing 2 of 3 items');
  // a group: (Hours < 2) brings Gamma in
  await page.locator('#pop [data-a=afgrp]').click();
  await page.locator('#pop [data-afp="2.0"][data-k=col]').selectOption(String(nc.id));
  await page.locator('#pop [data-afp="2.0"][data-k=op]').selectOption('lt');
  await page.locator('#pop [data-afp="2.0"][data-k=val]').fill('2');
  await page.locator('#pop [data-afp="2.0"][data-k=val]').press('Tab');
  await expect(page.locator('#pop .afh')).toContainText('Showing all 3 items');
  const v = (await full(a, id)).board.views[0];
  expect(v.fmode).toBe('or');
  expect(v.filters.map((x: any) => x.op)).toEqual(['between', 'gt', 'group']);
  await page.locator('#pop [data-a=afclear]').click();
  await expect(page.locator('.tbf')).not.toHaveClass(/on/);
  await page.keyboard.press('Escape');
  // Sort Hours Z → A, then hide the Hours column
  await page.locator('[data-a=vsort]').click();
  await page.locator(`#pop [data-a=vsortok][data-c="${nc.id}"][data-d=desc]`).click();
  await expect(page.locator('tr[data-i] [data-f=name]')).toHaveText(['Beta', 'Alpha', 'Gamma']);
  await page.locator('[data-a=vhide]').click();
  await page.locator(`#pop [data-hide="${nc.id}"]`).uncheck();
  await expect(page.locator(`#bv th[data-cw="${nc.id}"]`)).toHaveCount(0);
  await expect(page.locator('[data-a=vhide]')).toContainText('Hide / 1');
});
