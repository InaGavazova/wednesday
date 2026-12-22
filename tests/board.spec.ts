import { test, expect } from '@playwright/test';
import { loginOk, apiAs, boardByKey, full, newBoard, userId } from './helpers.js';

test('sidebar tree: folders and boards per workspace', async ({ page }) => {
  await loginOk(page);
  await page.getByRole('button', { name: 'Workspace', exact: true }).click();
  await page.locator('#pop button', { hasText: 'Sales' }).click();
  const side = page.locator('.side');
  await expect(side.locator('.fold')).toHaveText(['CRM', 'Clients']);
  await expect(side.getByRole('button', { name: 'Opportunities', exact: true })).toBeVisible();
  await expect(side.getByRole('button', { name: 'Client Management', exact: true })).toBeVisible();
  await expect(page.locator('h1')).toContainText('Leads');
});

test('board header: title and description are editable', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'team', 'Header test');
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('h1 [data-a=binfo]').click(); // the description lives in the popover
  const desc = page.locator('#pop [data-f=bdesc]');
  await desc.click();
  await desc.fill('Our short description');
  await desc.press('Enter');
  await expect.poll(async () => (await full(a, id)).board.description).toBe('Our short description');
  const title = page.locator('h1 [data-f=bname]');
  await title.click();
  await title.fill('Header test 2');
  await title.press('Enter');
  await expect(page.locator('.side .nav', { hasText: 'Header test 2' })).toBeVisible();
});

test('main table: default labels, add label, people, date picker, text, column menu', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'projects', 'Table test');
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('[data-add]').fill('Checklist');
  await page.locator('[data-add]').press('Enter');
  const row = page.locator('tr[data-i]', { hasText: 'Checklist' });
  await expect(row).toBeVisible();

  // the default labels; anyone can add one
  await row.locator('td.st').click();
  await expect(page.locator('#pop [data-a=pick]')).toHaveText(['In progress', 'Done', 'Stuck', '']);
  // Edit Labels -> + New label -> Apply, then pick it
  await page.locator('#pop [data-a=labedit]').click();
  await page.locator('#pop [data-a=lenew]').click();
  await page.locator('#pop .lerow:not(.ldef) .lein').last().fill('Stand-by');
  await page.locator('#pop [data-a=leapply]').click();
  await row.locator('td.st').click();
  await page.locator('#pop [data-a=pick]', { hasText: 'Stand-by' }).click();
  await expect(row.locator('td.st')).toHaveText('Stand-by');
  // a second click on the cell closes the picker; ✕ deletes a label
  await row.locator('td.st').click();
  await expect(page.locator('#pop')).toBeVisible();
  await row.locator('td.st').click();
  await expect(page.locator('#pop')).toBeHidden();
  await row.locator('td.st').click();
  await page.locator('#pop [data-a=labedit]').click();
  await page.locator('#pop .lerow:has(input[value="In progress"]) [data-a=lemore]').click();
  await page.locator('#pop .lerow:has(input[value="In progress"]) [data-a=labdel]').click();
  await page.locator('#pop [data-a=pcok]').click();
  await row.locator('td.st').click();
  await expect(page.locator('#pop [data-a=pick]')).toHaveText(['Done', 'Stuck', 'Stand-by', '']);
  // Edit labels: rename + Apply
  await page.locator('#pop [data-a=labedit]').click();
  await page.locator('#pop .lerow:has(input[value="Stand-by"]) .lein').fill('On hold');
  await page.locator('#pop [data-a=leapply]').click();
  await expect(row.locator('td.st')).toHaveText('On hold');
  await page.keyboard.press('Escape');

  await row.locator('td[data-a=pp]').click();
  await page.locator('#pop button', { hasText: 'Test Member' }).click();
  await expect(row.locator('td[data-a=pp] .av')).toHaveText(['TA', 'TM']); // whoever added it, and the new person

  await row.locator('td[data-a=dt]').click();
  await page.locator('#pop [data-a=dptoday]').click();
  await expect(row.locator('td[data-a=dt]')).not.toBeEmpty();

  // column menu: rename, change type, delete
  await page.locator('th', { hasText: 'Date' }).hover();
  await page.locator('th', { hasText: 'Date' }).locator('[data-a=colm]').click();
  await expect(page.locator('#pop button')).toHaveText(['Rename', 'Column colour', "Don't show in My Schedule / My Work", 'Change type', 'Delete']);
  await page.locator('#pop button', { hasText: 'Change type' }).click();
  await page.locator('#pop button', { hasText: /^Text$/ }).click();
  await expect(page.locator('.toast, #toast')).toContainText('Column type changed');
  await expect.poll(async () => (await full(a, id)).columns.find((c: any) => c.title === 'Date').type).toBe('text');
  // the date survives as text
  const f = await full(a, id);
  const dc = f.columns.find((c: any) => c.title === 'Date');
  expect(f.items[0].values[dc.id]).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  await page.locator('th', { hasText: 'Person' }).hover();
  await page.locator('th', { hasText: 'Person' }).locator('[data-a=colm]').click();
  await page.locator('#pop button', { hasText: 'Delete' }).click();
  await page.locator('#pop [data-a=pcok]').click();
  await expect(page.locator('th', { hasText: 'Person' })).toHaveCount(0);
});

test('filters: number, date and text conditions, and / or; full-width add input', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Filter conditions test');
  const f = await full(a, id);
  const num = (await (await a.post(`/api/boards/${id}/columns`, { data: { title: 'Budget', type: 'numbers' } })).json()).id;
  const date = f.columns.find((c: any) => c.type === 'date');
  const t = new Date().toISOString().slice(0, 10);
  for (const [n, b, d] of [['Small', 100, '2020-01-01'], ['Big', 5000, t], ['Mid', 900, '2099-01-01']] as const) {
    const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: n } })).json();
    await a.put(`/api/items/${iid}/values/${num}`, { data: { value: b } });
    await a.put(`/api/items/${iid}/values/${date.id}`, { data: { value: d } });
  }
  await loginOk(page);
  await page.goto(`/#b${id}`);
  const rows = page.locator('tr[data-i] [data-f=name]');
  await page.locator('[data-a=fquick]').click();
  await page.locator('#pop button', { hasText: 'Budget' }).click();
  await page.locator('#fval').fill('500');
  await page.locator('#pop [data-op=gt]').click();
  await expect(rows).toHaveText(['Big', 'Mid']);
  await expect(page.locator('.fchip')).toContainText('Budget > 500');
  await page.locator('[data-a=fquick]').click();
  await page.locator('#pop button', { hasText: 'Date' }).click();
  await page.locator('#pop [data-op=today]').click();
  await expect(rows).toHaveText(['Big']);
  await page.locator('[data-a=fmode]').click(); // and -> or
  await expect(page.locator('[data-a=fmode]')).toHaveText('or');
  await expect(rows).toHaveText(['Big', 'Mid']);
  await page.reload();
  await expect(rows).toHaveText(['Big', 'Mid']);
  await page.locator('[data-a=fdel]').first().click();
  await page.locator('[data-a=fdel]').first().click();
  await expect(rows).toHaveText(['Small', 'Big', 'Mid']);
  // full-width add row
  const add = page.locator('[data-add]').first();
  const w = await add.evaluate(el => el.getBoundingClientRect().width / el.closest('table')!.getBoundingClientRect().width);
  expect(w).toBeGreaterThan(0.9);
});

test('views: add Gantt and Calendar to any board; filters are saved on the view', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'marketing', 'Views test');
  const f = await full(a, id);
  const st = f.columns.find((c: any) => c.type === 'status');
  for (const [n, lab] of [['A', 1], ['B', 2]] as const) {
    const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: n } })).json();
    await a.put(`/api/items/${iid}/values/${st.id}`, { data: { value: lab } });
  }
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await page.locator('[data-a=fquick]').click();
  await page.locator('#pop button', { hasText: 'Status' }).click();
  await page.locator('#pop button', { hasText: 'is Done' }).click();
  await expect(page.locator('tr[data-i]')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.fchip')).toContainText('Status is Done');
  await expect(page.locator('tr[data-i]')).toHaveCount(1);

  for (const v of ['Gantt', 'Calendar']) {
    await page.locator('[data-a=vadd]').click();
    await page.locator('#pop button', { hasText: v }).click();
    await expect(page.locator('.tab.on')).toHaveText(v);
  }
  await expect(page.locator('.cal')).toBeVisible();
});

test('calendar: add on a day, change section at once, Done archives', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const b = await boardByKey(a, 's-u2');
  await loginOk(page);
  await page.goto(`/#b${b.id}`);
  await expect(page.locator('.tab.on')).toHaveText('Calendar');
  await page.locator('.cal .td').click();
  await page.locator('#cfn').fill('Test work day');
  await page.locator('#pop [data-a=cfok]').click();
  const ev = page.locator('.ev', { hasText: 'Test work day' });
  await expect(ev).toBeVisible();
  await ev.click();
  await page.locator('#pop .gch', { hasText: 'Internal' }).click();
  await expect(page.locator('#toast')).toContainText('Moved to Internal');
  await expect.poll(async () => { const F = await full(a, b.id); const it = F.items.find((i: any) => i.name === 'Test work day'); return F.groups.find((g: any) => g.id === it.group_id).name; }).toBe('Internal');
  await page.locator('#pop [data-a=cfdone]').click();
  await expect(page.locator('.ev', { hasText: 'Test work day' })).toHaveCount(0);
});

test('updates: @mention notifies the person, reply, bell opens the item', async ({ page, browser, baseURL }) => {
  const a = await apiAs(baseURL!);
  const b = await boardByKey(a, 's-u2');
  const f = await full(a, b.id);
  const { id: iid } = await (await a.post(`/api/boards/${b.id}/items`, { data: { group_id: f.groups[0].id, name: 'Brief for Robin' } })).json();
  await loginOk(page);
  await page.goto(`/#b${b.id}`);
  await page.locator('.tab', { hasText: 'Main table' }).click();
  await page.locator(`tr[data-i="${iid}"] [data-a=upd]`).click();
  // tabs, write box on top, @ autocomplete while typing, formatting
  await expect(page.locator('#drawer .dtabs .tab')).toHaveText([/^Updates/, 'Files', 'Activity Log']);
  await page.locator('#ut').pressSequentially('@Tes');
  // popup: avatar + name rows, keyboard Enter picks the highlighted one
  await expect(page.locator('#mac .macr.on')).toContainText('Test Member');
  await expect(page.locator('#mac .macr .av')).toHaveCount(await page.locator('#mac .macr').count());
  await page.locator('#ut').press('Enter');
  await expect(page.locator('#ut')).toHaveValue('@Test ');
  await page.locator('#ut').pressSequentially('the brief is ready ');
  await page.locator('#drawer [data-a=fmt][data-f=b]').click();
  await page.locator('#drawer [data-a=upost]').click();
  await expect(page.locator('#drawer .up')).toContainText('the brief is ready');
  await expect(page.locator('#drawer .up .ubody b')).toHaveText('bold');
  await expect(page.locator('#drawer .up .men')).toHaveText('@Test');
  await page.locator('#drawer [data-a=ulike]').first().click();
  await expect(page.locator('#drawer [data-a=ulike]').first()).toHaveText('👍 Like 1');
  await page.locator('#drawer [data-a=reply]').click();
  await page.locator('#ut').fill('and the folder too https://files.example.com/abc');
  await page.locator('#drawer [data-a=upost]').click();
  await expect(page.locator('#drawer .rep')).toContainText('and the folder too');
  // attach a file to an update
  await page.locator('#uf').setInputFiles({ name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.from('hello brief') });
  await expect(page.locator('#drawer .atts')).toContainText('brief.txt');
  await page.locator('#drawer [data-a=upost]').click();
  const att = page.locator('#drawer .up a.att', { hasText: 'brief.txt' });
  await expect(att).toBeVisible();
  const href = await att.getAttribute('href');
  expect(await (await page.request.get(href!)).text()).toBe('hello brief');

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await loginOk(p2, 'member@test.local', 'member-pass-1');
  await expect(p2.locator('[data-testid=bell] b')).toBeVisible();
  await p2.locator('[data-testid=bell]').click();
  await p2.locator('#pop button', { hasText: 'mentioned you on "Brief for Robin"' }).click();
  await expect(p2.locator('#drawer')).toContainText('the brief is ready');
  await ctx.close();
});

test('My work leaves out record boards (Projects 20xx, Wins, Goals, payments) and finished labels', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const { items } = await (await a.get('/api/mywork')).json();
  const boards = new Set(items.map((i: any) => i.board));
  for (const b of ['Project Register', 'Wins', 'All Payments', 'Monthly Payments', 'Cash Flow Report']) expect(boards.has(b), b).toBe(false);
  expect(items.some((i: any) => ['Standard', 'Won', 'Done', 'Fully Paid'].includes(i.status?.label))).toBe(false);
});

test('My work lists each group by the date it shows (a timeline by its end), then by name', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const me = (await (await a.get('/api/me')).json()).user.id;
  // a Monday, so the whole week is ahead; dates on two boards: one with a Date column, one with only a Timeline
  const today = '2031-03-03', day = (n: number) => `2031-03-${String(3 + n).padStart(2, '0')}`;
  const dateB = await full(a, await newBoard(a, 'projects', 'Sort by date'));
  const lineB = await full(a, await newBoard(a, 'projects', 'Sort by timeline'));
  await a.delete(`/api/columns/${lineB.columns.find((c: any) => c.type === 'date').id}`);
  const tl = (await (await a.post(`/api/boards/${lineB.board.id}/columns`, { data: { type: 'timeline', title: 'When' } })).json()).id;
  const mk = async (b: any, col: number, n: string, value: unknown) => {
    const { id } = await (await a.post(`/api/boards/${b.board.id}/items`, { data: { group_id: b.groups[0].id, name: n } })).json();
    await a.put(`/api/items/${id}/values/${b.columns.find((c: any) => c.type === 'people').id}`, { data: { value: [me] } });
    await a.put(`/api/items/${id}/values/${col}`, { data: { value } });
  };
  const dc = dateB.columns.find((c: any) => c.type === 'date').id;
  await mk(lineB, tl, 'Sort T ends day 6', { from: day(1), to: day(6) }); // starts early, ends late
  await mk(dateB, dc, 'Sort D day 3 b', day(3));
  await mk(dateB, dc, 'Sort D day 3 a', day(3));
  await mk(lineB, tl, 'Sort T ends day 4', { from: day(2), to: day(4) });
  await mk(dateB, dc, 'Sort D day 2', day(2));
  const { items } = await (await a.get(`/api/mywork?today=${today}`)).json();
  const week = items.filter((i: any) => i.cat === 'week' && i.name.startsWith('Sort '));
  expect(week.map((i: any) => i.name)).toEqual(['Sort D day 2', 'Sort D day 3 a', 'Sort D day 3 b', 'Sort T ends day 4', 'Sort T ends day 6']);
});

test('My work: Overdue / Today / This week, date regroups, Done removes', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'projects', 'My work test');
  const f = await full(a, id);
  const pc = f.columns.find((c: any) => c.type === 'people'), dc = f.columns.find((c: any) => c.type === 'date'), sc = f.columns.find((c: any) => c.type === 'status');
  const me = (await (await a.get('/api/me')).json()).user.id;
  const d = (o: number) => { const x = new Date(); x.setDate(x.getDate() + o); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const mk = async (n: string, date: string) => { const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: n } })).json(); await a.put(`/api/items/${iid}/values/${pc.id}`, { data: { value: [me] } }); await a.put(`/api/items/${iid}/values/${dc.id}`, { data: { value: date } }); return iid; };
  await mk('Late thing', d(-3));
  await mk('Today thing', d(0));
  await mk('Far thing', d(40));
  await loginOk(page);
  await expect(page.locator('h1')).toHaveText('My work');
  await expect(page.locator('.sec')).toHaveCount(3);
  await expect(page.locator('.sec', { hasText: 'Later' })).toHaveCount(0);
  const overdue = page.locator('.tw').nth(0);
  await expect(page.locator('tr', { hasText: 'Late thing' })).toBeVisible();
  await expect(page.locator('tr', { hasText: 'Far thing' })).toHaveCount(0);
  // move the late one to today with the calendar
  await page.locator('tr', { hasText: 'Late thing' }).locator('[data-a=mwdate]').click();
  await page.locator('#pop [data-a=dptoday]').click();
  await expect.poll(async () => (await (await a.get('/api/mywork')).json()).items.find((x: any) => x.name === 'Late thing').cat).toBe('today');
  await expect(page.locator('tr', { hasText: 'Late thing' })).toBeVisible();
  // Done removes it
  await page.locator('tr', { hasText: 'Today thing' }).locator('[data-a=mwst]').click();
  await page.locator('#pop button', { hasText: 'Done' }).click();
  await expect(page.locator('tr', { hasText: 'Today thing' })).toHaveCount(0);
  void overdue; void sc;
});

test('My work: a range item gets start + end (both change); Board opens in a new tab; columns resize', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'projects', 'Range test');
  const f = await full(a, id);
  const pc = f.columns.find((c: any) => c.type === 'people'), dc = f.columns.find((c: any) => c.type === 'date');
  await a.patch(`/api/columns/${dc.id}`, { data: { settings: { ...dc.settings, no_mywork: 1 } } });
  const tl = await (await a.post(`/api/boards/${id}/columns`, { data: { title: 'Timeline', type: 'timeline' } })).json();
  const me = (await (await a.get('/api/me')).json()).user.id;
  const td = new Date().toISOString().slice(0, 10);
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Range thing' } })).json();
  await a.put(`/api/items/${iid}/values/${pc.id}`, { data: { value: [me] } });
  await a.put(`/api/items/${iid}/values/${tl.id}`, { data: { value: { from: td, to: td } } });
  await loginOk(page);
  const row = page.locator('tr', { hasText: 'Range thing' });
  await expect(row.locator('a.mwb')).toHaveAttribute('target', '_blank');
  await row.locator('[data-a=mwdate]').click();
  await expect(page.locator('#pop .dpse')).toContainText('Start');
  const end = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  await page.locator(`#pop [data-a=dpd][data-d="${td}"]`).click();
  if (end.slice(0, 7) !== td.slice(0, 7)) await page.locator('#pop [data-a=dpm][data-d="1"]').click();
  await page.locator(`#pop [data-a=dpd][data-d="${end}"]`).click();
  await expect.poll(async () => (await full(a, id)).items.find((i: any) => i.id === iid).values[tl.id]).toEqual({ from: td, to: end });
  const th = page.locator('.mwt th[data-mwk="3"]').first();
  await expect(th).toBeVisible();
  await page.waitForTimeout(600);
  await th.scrollIntoViewIfNeeded();
  const w0 = (await th.boundingBox())!.width;
  const g = (await th.locator('.mwrz').boundingBox())!;
  await page.mouse.move(g.x + 2, g.y + 5); await page.mouse.down(); await page.mouse.move(g.x + 82, g.y + 5, { steps: 4 }); await page.mouse.up();
  expect((await th.boundingBox())!.width).toBeGreaterThan(w0 + 50);
});

test('buttons run automations: New offer in Client Management moves the item to Opportunities', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const cm = await boardByKey(a, 'clients');
  const rv = await boardByKey(a, 'crm-opp');
  const f = await full(a, cm.id);
  await a.post(`/api/boards/${cm.id}/items`, { data: { group_id: f.groups[0].id, name: 'Garden offer' } });
  await loginOk(page);
  await page.goto(`/#b${cm.id}`);
  const row = page.locator('tr[data-i]', { hasText: 'Garden offer' });
  // creator is assigned as People
  await expect(row.locator('td[data-a=pp] .av')).toHaveText('TA');
  await row.getByRole('button', { name: 'New offer' }).click();
  await expect(page.locator('#toast')).toContainText('1 item moved to Opportunities');
  await expect(page.locator('#toast .tlink')).toHaveText(['Go to board', 'Undo']);
  await expect(page.locator('tr[data-i]', { hasText: 'Garden offer' })).toHaveCount(0);
  expect((await full(a, rv.id)).items.map((i: any) => i.name)).toContain('Garden offer');
  // Undo brings it back with its values
  await page.locator('#toast [data-a=undo]').click();
  await expect(page.locator('tr[data-i]', { hasText: 'Garden offer' })).toHaveCount(1);
  await expect(page.locator('tr[data-i]', { hasText: 'Garden offer' }).locator('td[data-a=pp] .av')).toHaveText('TA');
  expect((await full(a, rv.id)).items.map((i: any) => i.name)).not.toContain('Garden offer');
});

test('Undo works for a status rule, a delete button and Move to board', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const leads = await boardByKey(a, 'crm-leads'), opp = await boardByKey(a, 'crm-opp'), cm = await boardByKey(a, 'clients');
  const fl = await full(a, leads.id), fc = await full(a, cm.id);
  const { id: l1 } = await (await a.post(`/api/boards/${leads.id}/items`, { data: { group_id: fl.groups[0].id, name: 'Undo lead' } })).json();
  const { id: c1 } = await (await a.post(`/api/boards/${cm.id}/items`, { data: { group_id: fc.groups[0].id, name: 'Undo client' } })).json();
  await loginOk(page);
  // 1) status rule: Temperature -> Warm moves to Opportunities
  await page.goto(`/#b${leads.id}`);
  await page.locator('.tab', { hasText: 'Main table' }).first().click();
  const temp = fl.columns.find((c: any) => c.title === 'Temperature');
  await page.locator(`tr[data-i="${l1}"] td[data-c="${temp.id}"]`).click();
  await page.locator('#pop .lblk', { hasText: 'Warm' }).click();
  await expect(page.locator('#toast')).toContainText('Opportunities');
  await page.locator('#toast [data-a=undo]').click();
  await expect(page.locator('#toast')).toContainText('Undone');
  await expect.poll(async () => (await full(a, leads.id)).items.some((i: any) => i.id === l1)).toBe(true);
  expect((await full(a, opp.id)).items.some((i: any) => i.id === l1)).toBe(false);
  // 2) Move to board from the item menu
  await page.locator(`tr[data-i="${l1}"]`).hover();
  await page.locator(`tr[data-i="${l1}"] [data-a=imenu]`).click();
  await page.locator('#pop [data-a=imoveb]').click();
  await page.locator('#lsq').fill('opport');
  await page.locator('#pop [data-a=imovebok]:visible').click();
  await expect(page.locator('#toast [data-a=undo]')).toBeVisible();
  await page.locator('#toast [data-a=undo]').click();
  await expect.poll(async () => (await full(a, leads.id)).items.some((i: any) => i.id === l1)).toBe(true);
  // 3) a button that deletes the item ("No Follow up") comes back with Undo
  await page.goto(`/?r=1#b${cm.id}`);
  const row = page.locator(`tr[data-i="${c1}"]`);
  await row.getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator(`tr[data-i="${c1}"]`)).toHaveCount(0);
  await page.locator('#toast [data-a=undo]').click();
  await expect(page.locator(`tr[data-i="${c1}"]`)).toHaveCount(1);
});

test('numbers summary row: sum by default, can switch to average', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const bid = await newBoard(a, 'team', 'Hours test');
  const b = { id: bid };
  await a.post(`/api/boards/${bid}/columns`, { data: { type: 'numbers', title: 'Hours' } });
  const f = await full(a, b.id);
  const hc = f.columns.find((c: any) => c.title === 'Hours');
  for (const h of [2, 4]) { const { id } = await (await a.post(`/api/boards/${b.id}/items`, { data: { group_id: f.groups[0].id, name: 'OT ' + h } })).json(); await a.put(`/api/items/${id}/values/${hc.id}`, { data: { value: h } }); }
  await loginOk(page);
  await page.goto(`/#b${b.id}`);
  const sum = page.locator('section.grp').first().locator('tr.sum');
  await expect(sum).toContainText('6');
  await expect(sum.locator('select')).toHaveCount(0);
  await sum.locator('[data-a=summ]').click();
  await page.locator('#pop [data-a=sumset]', { hasText: 'Average' }).click();
  await expect(page.locator('section.grp').first().locator('tr.sum')).toContainText('3');
  // unit: EUR / USD / number / %
  await page.locator('section.grp').first().locator('tr.sum [data-a=summ]').click();
  await page.locator('#pop [data-a=sumunit]', { hasText: 'USD' }).click();
  await expect(page.locator('section.grp').first().locator('tr.sum b')).toHaveText('$3');
  await expect(page.locator('section.grp').first().locator('tbody tr[data-i]').first()).toContainText('$');
});

test('view-only member sees no edit controls', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'finance', 'Readonly');
  const { workspaces } = await (await a.get('/api/workspaces')).json();
  const fin = workspaces.find((w: any) => w.key === 'finance');
  const { users } = await (await a.get('/api/users')).json();
  const m = users.find((u: any) => u.email === 'member@test.local');
  await a.put('/api/permissions', { data: { user_id: m.id, workspace_id: fin.id, board_id: id, level: 'view' } });
  const f = await full(a, id);
  await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'Invoice 1' } });
  await loginOk(page, 'member@test.local', 'member-pass-1');
  await page.goto(`/#b${id}`);
  await expect(page.locator('tr[data-i]')).toHaveText(/Invoice 1/);
  await expect(page.locator('[data-add]')).toHaveCount(0);
  await expect(page.locator('.pill', { hasText: 'View only' })).toBeVisible();
});

test('more column types: phone, rating, tags, hour, week, progress, item ID, creation log, last updated', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'team', 'Types test');
  for (const [title, type] of [['Phone', 'phone'], ['Rating', 'rating'], ['Tags', 'tags'], ['Hour', 'hour'], ['Week', 'week'], ['Progress', 'progress'], ['Item ID', 'item_id'], ['Created', 'creation_log'], ['Updated', 'last_updated']])
    expect((await a.post(`/api/boards/${id}/columns`, { data: { title, type } })).ok()).toBe(true);
  const F = await full(a, id);
  const C = (t: string) => F.columns.find((c: any) => c.title === t).id;
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Row' } })).json();
  expect((await a.put(`/api/items/${iid}/values/${C('Hour')}`, { data: { value: '25:00' } })).status()).toBe(400);
  await a.put(`/api/items/${iid}/values/${C('Week')}`, { data: { value: '2026-12-10' } });
  await a.put(`/api/items/${iid}/values/${C('Phone')}`, { data: { value: '+1 202 555 0123' } });
  await a.put(`/api/items/${iid}/values/${C('Status')}`, { data: { value: F.columns.find((c: any) => c.title === 'Status').settings.labels.find((l: any) => l.label === 'Done').id } });

  await loginOk(page);
  await page.goto(`/#b${id}`);
  const row = page.locator(`tr[data-i="${iid}"]`);
  await row.locator(`[data-c="${C('Rating')}"] [data-a=rate][data-n="4"]`).click();
  await expect(row.locator('.star.on')).toHaveCount(4);
  await row.locator(`[data-c="${C('Tags')}"]`).click();
  await page.locator('#pop input').fill('brand, 2d');
  await page.locator('#pop input').press('Enter');
  await expect(row.locator('.chip.tag')).toHaveText(['#brand', '#2d']);
  await row.locator(`[data-c="${C('Hour')}"]`).click();
  await page.locator('#pop input').fill('9:30');
  await page.locator('#pop input').press('Enter');
  await expect(row.locator(`[data-c="${C('Hour')}"]`)).toHaveText('09:30');
  await expect(row.locator(`[data-c="${C('Week')}"]`)).toContainText('W50');
  await expect(row.locator(`[data-c="${C('Progress')}"]`)).toContainText('100%');
  await expect(row.locator(`[data-c="${C('Item ID')}"]`)).toHaveText(String(iid));
  await expect(row.locator(`[data-c="${C('Phone')}"] a[href^="tel:"]`)).toBeVisible();
});

test('Connect boards, Mirror and Dependency: pick linked items, mirror their value', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const tA = await newBoard(a, 'team', 'Clients test');
  const FA = await full(a, tA);
  const amount = (await (await a.post(`/api/boards/${tA}/columns`, { data: { title: 'Budget', type: 'numbers' } })).json()).id;
  const { id: acme } = await (await a.post(`/api/boards/${tA}/items`, { data: { group_id: FA.groups[0].id, name: 'Acme Studio' } })).json();
  await a.put(`/api/items/${acme}/values/${amount}`, { data: { value: 5000 } });
  const tB = await newBoard(a, 'team', 'Deals test');
  const FB = await full(a, tB);
  const { id: deal } = await (await a.post(`/api/boards/${tB}/items`, { data: { group_id: FB.groups[0].id, name: 'Catering deal' } })).json();
  const { id: deal2 } = await (await a.post(`/api/boards/${tB}/items`, { data: { group_id: FB.groups[0].id, name: 'Follow-up deal' } })).json();
  const rel = (await (await a.post(`/api/boards/${tB}/columns`, { data: { title: 'Client', type: 'board_relation', settings: { board_id: tA } } })).json()).id;
  const mir = (await (await a.post(`/api/boards/${tB}/columns`, { data: { title: 'Client budget', type: 'mirror', settings: { rel, col: 'Budget' } } })).json()).id;
  const dep = (await (await a.post(`/api/boards/${tB}/columns`, { data: { title: 'Depends on', type: 'dependency' } })).json()).id;
  // only items of the connected board are accepted
  expect((await a.put(`/api/items/${deal}/values/${rel}`, { data: { value: [deal2] } })).status()).toBe(400);

  await loginOk(page);
  await page.goto(`/#b${tB}`);
  const row = page.locator(`tr[data-i="${deal}"]`);
  await row.locator(`[data-c="${rel}"]`).click();
  await page.locator('#relq').fill('acme');
  await page.locator('#pop [data-a=relpick]', { hasText: 'Acme Studio' }).click();
  await page.keyboard.press('Escape');
  await expect(row.locator(`[data-c="${rel}"] .chip.rel`)).toHaveText('↗ Acme Studio');
  await expect(row.locator(`[data-c="${mir}"]`)).toHaveText('5,000');
  await row.locator(`[data-c="${dep}"]`).click();
  await expect(page.locator('#pop [data-a=relpick]', { hasText: 'Catering deal' })).toHaveCount(0); // not itself
  await page.locator('#pop [data-a=relpick]', { hasText: 'Follow-up deal' }).click();
  await page.keyboard.press('Escape');
  await expect(row.locator(`[data-c="${dep}"] .chip.rel`)).toContainText('Follow-up deal');
});

test('Subitems: open under the item, add subitems and a subitem column', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'team', 'Subitems test');
  const F = await full(a, id);
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Garden party' } })).json();
  await loginOk(page);
  await page.goto(`/#b${id}`);
  const row = page.locator(`tr[data-i="${iid}"]`);
  await row.locator('[data-a=subtg]').click();
  await page.locator(`[data-addsub="${iid}"]`).fill('Outline');
  await page.locator(`[data-addsub="${iid}"]`).press('Enter');
  await expect(page.locator(`table.subtable[data-parent="${iid}"] tbody tr[data-i]`)).toHaveCount(1);
  await page.locator(`[data-addsub="${iid}"]`).fill('Checklist');
  await page.locator(`[data-addsub="${iid}"]`).press('Enter');
  const sub = page.locator(`table.subtable[data-parent="${iid}"]`);
  await expect(sub.locator('tbody tr[data-i] [data-f=name]')).toHaveText(['Outline', 'Checklist']);
  await expect(row.locator('[data-a=subtg] small')).toHaveText('2');
  await sub.locator('[data-a=coladd]').click();
  await page.locator('#pop [data-a=colnew][data-k=status]').click();
  await expect(sub.locator('thead th')).toContainText(['Subitem', 'Status']);
  await expect(page.locator('section.grp').first().locator('> div > table > thead th', { hasText: 'Status' })).toHaveCount(1); // parent table unchanged
});

test('Knowledge Hub: cards; a member can add and edit their own entry', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const b = await boardByKey(a, 'hub');
  // view only: Knowledge Hub still lets everyone add entries
  await a.put('/api/permissions', { data: { user_id: await userId(a, 'member@test.local'), workspace_id: b.workspace_id, board_id: b.id, level: 'view' } });
  await loginOk(page, 'member@test.local', 'member-pass-1');
  await page.goto(`/#b${b.id}`);
  await expect(page.locator('.tab.on')).toHaveText('Hub');
  // categories panel, stats, big search, + Add
  await expect(page.locator('.libcats .libcat').first()).toHaveText(/All/);
  await expect(page.locator('.libstats .stat')).toHaveCount(3);
  const total = Number(await page.getByTestId('lib-total').textContent());
  await page.locator('.libcat', { hasText: 'Articles' }).click();
  await expect(page.locator('.libcat.on')).toContainText('Articles');
  await page.locator('.libbar [data-a=hubadd]').click();
  await page.locator('#hn').fill('Design Weekly');
  await page.locator('#hl').fill('design-weekly.example.com');
  await page.locator('#hnote').fill('Weekly deep dives');
  await page.locator('#pop [data-a=hubok]').click();
  await expect(page.getByTestId('lib-total')).toHaveText(String(total + 1));
  const card = page.locator('.lcard', { hasText: 'Design Weekly' });
  await expect(card.locator('.chip.cat')).toHaveText('Articles');
  await expect(card).toContainText('Last updated');
  await expect(card).toContainText('Test Member');
  await expect(card.locator('a.op')).toHaveAttribute('href', 'https://design-weekly.example.com');
  await expect(card).toContainText('Weekly deep dives');
  await card.locator('[data-a=hubedit]').click();
  await page.locator('#hn').fill('Design Weekly newsletter');
  await page.locator('#pop [data-a=hubok]').click();
  await expect(page.locator('.lcard', { hasText: 'Design Weekly newsletter' })).toBeVisible();
  await page.locator('.libcat', { hasText: 'All' }).click();
  await page.locator('#q').fill('newsletter');
  await expect(page.getByTestId('lib-count')).toHaveText('1 item');
  // the card opens with everything in it
  await page.locator('.lcard', { hasText: 'Design Weekly newsletter' }).locator('.lt').click();
  await expect(page.locator('.hubdlg h2')).toHaveText('Design Weekly newsletter');
  await expect(page.locator('.hubdlg')).toContainText('Weekly deep dives');
  // Edit from the open card works (the form is on top, not under the overlay)
  await page.locator('.hubdlg [data-a=hubedit]').click();
  await expect(page.locator('.hubov')).toHaveCount(0);
  await page.locator('#hn').fill('Design Weekly newsletter weekly');
  await page.locator('#pop [data-a=hubok]').click();
  await expect(page.locator('.lcard', { hasText: 'Design Weekly newsletter weekly' })).toBeVisible();
  await expect(page.locator('.hubdlg')).toHaveCount(0);
  // a category is required; a member can add their own category and a file
  await page.locator('#q').fill('');
  await page.locator('.libbar [data-a=hubadd]').click();
  await page.locator('#hn').fill('Colour palettes');
  await page.locator('#hcat').selectOption('');
  await page.locator('#pop [data-a=hubok]').click();
  await expect(page.locator('#toast')).toContainText('Choose a category');
  await page.locator('#hcat').selectOption('new');
  await page.locator('#hcatn').fill('Palettes');
  await page.locator('#hf').setInputFiles({ name: 'palette.txt', mimeType: 'text/plain', buffer: Buffer.from('red, yellow') });
  await expect(page.locator('#hfiles')).toContainText('palette.txt');
  await page.locator('#pop [data-a=hubok]').click();
  await expect(page.locator('.libcat', { hasText: 'Palettes' })).toBeVisible();
  const pc = page.locator('.lcard', { hasText: 'Colour palettes' });
  await expect(pc.locator('.chip.cat')).toHaveText('Palettes');
  await pc.locator('.lt').click();
  await expect(page.locator('.hubdlg a.att')).toContainText('palette.txt');
});
