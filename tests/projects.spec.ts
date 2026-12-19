import { test, expect } from '@playwright/test';
import { loginOk, apiAs, boardByKey, full } from './helpers.js';

const tree = async (a: any) => (await (await a.get('/api/workspaces')).json()).workspaces;
const treeBoards = async (a: any) => (await tree(a)).flatMap((w: any) => w.boards);

test('a project board: template groups, project card, Gantt with client steps', async ({ page }) => {
  await loginOk(page);
  await page.goto('/#register');
  await page.locator('.side').getByRole('button', { name: 'Office move', exact: true }).click();
  await expect(page.locator('.pc')).toContainText('Project brief');
  await expect(page.locator('section.grp [data-f=grp]').first()).toHaveText('Planning');
  await page.locator('.tab', { hasText: 'Gantt' }).click();
  await expect(page.locator('#bv')).toContainText('Concept');
  // every task with "client" in its name is a client step (CLIENT tag), others are not
  const clientRows = page.locator('.gr', { has: page.locator('.gl', { hasText: /client/i }) });
  expect(await clientRows.count()).toBeGreaterThan(0);
  for (const r of await clientRows.all()) await expect(r.locator('.cat')).toHaveText('CLIENT');
  await expect(page.locator('.gr', { hasText: 'Concept' }).locator('.cat')).toHaveCount(0);
});

test('Create project: template, name and folder', async ({ page, baseURL }) => {
  await loginOk(page);
  await page.goto('/#register');
  await page.getByRole('button', { name: '+ Create project' }).click();
  await expect(page.locator('#pop [data-a=cpt]')).toHaveText(['Project', 'Website', 'Campaign', 'Simple']);
  await page.locator('#pop [data-a=cpt]', { hasText: 'Website' }).click();
  await page.locator('#cpn').fill('2002 | Test Client');
  await expect(page.locator('#pop [data-a=cpf]')).toHaveText(['Active projects', 'Internal projects']);
  await page.locator('#pop [data-a=cpf]', { hasText: 'Internal projects' }).click();
  await page.locator('#pop [data-a=cpok]').click();
  await expect(page.locator('h1')).toContainText('2002 | Test Client');
  await expect(page.locator('tr[data-i]', { hasText: 'Wireframes' })).toBeVisible();
  const pw = (await tree(await apiAs(baseURL!))).find((w: any) => w.key === 'projects');
  const b = pw.boards.find((x: any) => x.name === '2002 | Test Client');
  expect(pw.folders.find((f: any) => f.id === b.folder_id).name).toBe('Internal projects');
});

test('a numbered Project Register row creates a project board and a payment, which then follow the row', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const reg = await boardByKey(a, 'register');
  await loginOk(page);
  await page.goto(`/#b${reg.id}`);
  await page.locator('.tab', { hasText: 'Main table' }).click();
  await page.locator('[data-add]').first().fill('2001');
  await page.locator('[data-add]').first().press('Enter');
  await expect(page.locator('#toast')).toContainText('Project board and payment item created');
  const made = (await treeBoards(a)).find((x: any) => x.name === '2001');
  expect(made).toBeTruthy();
  const payments = async () => full(a, (await boardByKey(a, 'allpay')).id);
  expect((await payments()).items.map((i: any) => i.name)).toContain('2001');

  const F = await full(a, reg.id);
  const it = F.items.find((i: any) => i.name === '2001'), C = (t: string) => F.columns.find((c: any) => c.title === t);
  const set = (t: string, value: unknown) => a.put(`/api/items/${it.id}/values/${C(t).id}`, { data: { value } });
  await set('Client', 'sample school'); // already a client on an older row
  await set('Project name', 'Harvest fair');
  await set('Package', C('Package').settings.labels.find((l: any) => l.label === 'Premium').id);
  const b = (await treeBoards(a)).find((x: any) => x.id === made.id);
  expect(b.name).toBe('2001 | sample school | Harvest fair | Premium');
  expect((await full(a, b.id)).board.meta.project).toMatchObject({ pkg: 'Premium', ret: true, short: 'Harvest fair' });
  expect((await full(a, reg.id)).items.find((i: any) => i.id === it.id).values[C('Returning client').id]).toBe(true);
  const P = await payments(), pc = P.columns.find((c: any) => c.title === 'Project').id;
  expect(P.items.find((i: any) => i.name === 'sample school').values[pc]).toBe('Harvest fair');
  // a row without a number creates nothing
  await a.post(`/api/boards/${reg.id}/items`, { data: { group_id: F.groups[0].id, name: 'Office rent' } });
  expect((await treeBoards(a)).some((x: any) => x.name === 'Office rent')).toBe(false);
  // "2003 | Name" typed at once
  await a.post(`/api/boards/${reg.id}/items`, { data: { group_id: F.groups[0].id, name: '2003 | Pipe Name' } });
  expect((await payments()).items.find((i: any) => i.name === '2003').values[pc]).toBe('Pipe Name');
});

test('Marketing: create a board from the content calendar template', async ({ page }) => {
  await loginOk(page);
  await page.goto('/#publishing');
  await page.getByRole('button', { name: '+ Create from template' }).click();
  await page.locator('#mkn').fill('January');
  await page.locator('#pop [data-a=mkok]').click();
  await expect(page.locator('h1')).toContainText('January');
  await expect(page.locator('section.grp').first()).toContainText('Planned');
});

test('updates drawer closes on navigation and on Escape', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const b = await boardByKey(a, 'expenses');
  const f = await full(a, b.id);
  const { id } = await (await a.post(`/api/boards/${b.id}/items`, { data: { group_id: f.groups[0].id, name: 'Drawer test' } })).json();
  await loginOk(page);
  await page.goto(`/#b${b.id}`);
  await page.locator(`tr[data-i="${id}"] [data-a=upd]`).click();
  await expect(page.locator('#drawer')).toHaveClass(/open/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#drawer')).not.toHaveClass(/open/);
  await page.locator(`tr[data-i="${id}"] [data-a=upd]`).click();
  await expect(page.locator('#drawer')).toHaveClass(/open/);
  await page.goto('/#register');
  await expect(page.locator('#drawer')).not.toHaveClass(/open/);
});

test('client view and share link: no login, no internal rows, no project number', async ({ page, baseURL, browser }) => {
  const a = await apiAs(baseURL!);
  const b = (await treeBoards(a)).find((x: any) => x.name.startsWith('1001 |'));
  const F = await full(a, b.id), tl = F.columns.find((c: any) => c.type === 'timeline').id;
  for (const n of ['Brief', 'Final invoice']) await a.put(`/api/items/${F.items.find((i: any) => i.name === n).id}/values/${tl}`, { data: { value: { from: '2027-02-01', to: '2027-02-03' } } });
  await loginOk(page);
  await page.goto(`/#b${b.id}`);
  // a project from the Project Register takes its package from the row, so the card only shows it
  await expect(page.locator('.pc [data-a=ppkg]')).toHaveCount(0);
  await expect(page.locator('.pc')).toContainText('Standard');
  await page.locator('.tab', { hasText: 'Gantt' }).click();
  await expect(page.locator('#bv')).toContainText('Final invoice');
  await page.locator('#gcv').check();
  await expect(page.locator('.cvnote')).toBeVisible();
  await expect(page.locator('#bv')).not.toContainText('Final invoice');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const [pub] = await Promise.all([page.context().waitForEvent('page'), page.locator('[data-a=gshare]').click()]);
  await pub.waitForLoadState();
  expect(pub.url()).toMatch(/\/share\/[a-f0-9]{32}$/);
  const anon = await browser.newContext(), ap = await anon.newPage();
  await ap.goto(pub.url());
  await expect(ap.locator('.gt')).toBeVisible();
  await expect(ap.locator('header')).toContainText('Example Bakery | Website refresh');
  await expect(ap.locator('header')).not.toContainText('1001');
  await expect(ap.locator('header .logo')).toHaveText('Wednesday');
  await expect(ap.locator('body')).not.toContainText('Final invoice');
  await expect(ap.locator('[data-a]')).toHaveCount(0);
  await anon.close();
});

test('All Payments: Gross USD becomes Net EUR at the ECB rate, rounded down', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const ap = await boardByKey(a, 'allpay');
  const f = await full(a, ap.id);
  const { id } = await (await a.post(`/api/boards/${ap.id}/items`, { data: { group_id: f.groups[0].id, name: '1778' } })).json();
  await loginOk(page);
  await page.goto(`/#b${ap.id}`);
  const col = (t: string) => f.columns.find((c: any) => c.title === t).id;
  await page.locator(`tr[data-i="${id}"] td[data-c="${col('Gross Payment (USD)')}"]`).click();
  await page.keyboard.type('100');
  await page.keyboard.press('Enter');
  // 100 / 1.08 = 92.59 -> 92
  await expect(page.locator(`tr[data-i="${id}"] td[data-c="${col('Net Payment (EUR)')}"]`)).toContainText('92');
  expect((await full(a, ap.id)).items.find((i: any) => i.id === id).values[col('Net Payment (EUR)')]).toBe(92);
});
