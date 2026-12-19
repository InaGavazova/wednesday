import { test, expect, type Page } from '@playwright/test';
import { loginOk, apiAs, full, newBoard, userId, boardByKey } from './helpers.js';

// branded dropdowns in the builder: open, then pick by visible text
async function pick(page: Page, key: string, text: string) {
  await page.getByTestId('auto-builder').locator(`[data-ab="${key}"]`).click();
  await page.locator('#pop [data-a=ddp]', { hasText: text }).first().click();
}

test('an admin builds an automation: When Status changes to Done, set Date and notify a person', async ({ page, browser, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'team', 'Auto builder test');
  const F = await full(a, id);
  const status = F.columns.find((c: any) => c.type === 'status');
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Checklist v2' } })).json();

  await loginOk(page);
  await page.goto('/#pg-autos');
  await page.locator('[data-a=abnew]').click();
  const ab = page.getByTestId('auto-builder');
  // boards are grouped by workspace
  await ab.locator('[data-ab=b]').click();
  await expect(page.locator('#pop .pop-sec').first()).toBeVisible();
  await page.locator('#pop [data-a=ddp]', { hasText: 'Auto builder test' }).click();
  await pick(page, 'on', 'a status changes to');
  await pick(page, 'col', 'Status');
  await pick(page, 'val', 'Done');
  await pick(page, 'act', 'notify someone');
  await pick(page, 'user', 'Test Member');
  await expect(page.getByTestId('auto-sentence')).toHaveText('When Status changes to Done, notify Test Member');
  await expect(ab.locator('select')).toHaveCount(0);
  await ab.locator('[data-a=absave]').click();
  await expect(page.locator('.rule', { hasText: 'When Status changes to Done, notify Test Member' })).toContainText('yours');

  await page.locator('[data-a=abnew]').click();
  await page.getByTestId('auto-builder').locator('[data-ab=b]').click();
  await page.locator('#pop [data-a=ddp]', { hasText: 'Auto builder test' }).click();
  await pick(page, 'on', 'a status changes to');
  await pick(page, 'col', 'Status');
  await pick(page, 'val', 'Done');
  await pick(page, 'act', 'set a column');
  await pick(page, 'tcol', 'Date');
  await expect(page.getByTestId('auto-sentence')).toHaveText('When Status changes to Done, set Date to today');
  await page.getByTestId('auto-builder').locator('[data-a=absave]').click();
  await expect(page.locator('.rule', { hasText: 'set Date to today' })).toBeVisible();

  const done = status.settings.labels.find((l: any) => l.label === 'Done').id;
  const out = await (await a.put(`/api/items/${iid}/values/${status.id}`, { data: { value: done } })).json();
  expect(out.automation.done.length).toBe(2);
  const F2 = await full(a, id);
  const date = F2.columns.find((c: any) => c.type === 'date');
  expect(F2.items.find((i: any) => i.id === iid).values[date.id]).toBe(new Date().toISOString().slice(0, 10));

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await loginOk(p2, 'member@test.local', 'member-pass-1');
  await p2.locator('[data-testid=bell]').click();
  await expect(p2.locator('#pop')).toContainText('Checklist v2');
  await ctx.close();

  await page.locator('.rule', { hasText: 'set Date to today' }).locator('[data-a=abdel]').click();
  await expect(page.locator('.rule', { hasText: 'set Date to today' })).toHaveCount(0);
});

test('Builder: condition, post an update, create item in another board, any column changes', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'team', 'Cond test');
  const F = await full(a, id);
  const status = F.columns.find((c: any) => c.type === 'status');
  const L = (n: string) => status.settings.labels.find((l: any) => l.label === n).id;
  const target = await newBoard(a, 'team', 'Cond target');
  await a.patch(`/api/boards/${target}`, { data: { name: 'Cond target' } });
  const tkey = `ct-${Date.now()}`;
  // the builder offers boards with a key; give the target one through the rule directly
  const rules = [
    { s: 'When Status changes to Done and only if Status is Done, post the update "Ready"', on: 'status', col: 'Status', val: 'Done', ccol: 'Status', cval: 'Done', act: 'update', msg: 'Ready', live: true, mine: true },
    { s: 'When any column changes and only if Status is Stuck, create an item in Cond target', on: 'change', ccol: 'Status', cval: 'Stuck', act: 'create', to: String(target), live: true, mine: true },
  ];
  expect((await a.patch(`/api/boards/${id}`, { data: { automations: rules } })).ok()).toBe(true);
  void tkey;
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Summer flyer' } })).json();
  let out = await (await a.put(`/api/items/${iid}/values/${status.id}`, { data: { value: L('Done') } })).json();
  expect(out.automation.done).toEqual([rules[0].s]);
  const ups = (await (await a.get(`/api/items/${iid}/updates`)).json()).updates;
  expect(ups[0].body).toBe('Ready');
  out = await (await a.put(`/api/items/${iid}/values/${status.id}`, { data: { value: L('Stuck') } })).json();
  expect(out.automation.done).toEqual([rules[1].s]);
  const T = await full(a, target);
  expect(T.items.some((i: any) => i.name === 'Summer flyer')).toBe(true);

  // the builder UI shows the condition in the sentence
  await loginOk(page);
  await page.goto('/#pg-autos');
  await page.locator('[data-a=abnew]').click();
  await page.getByTestId('auto-builder').locator('[data-ab=b]').click();
  await page.locator('#pop [data-a=ddp]', { hasText: 'Cond test' }).click();
  await pick(page, 'on', 'a column changes');
  await pick(page, 'ccol', 'Status');
  await pick(page, 'cval', 'Stuck');
  await pick(page, 'act', 'post an update');
  await page.getByTestId('auto-builder').locator('input[data-ab=msg]').fill('Needs a look');
  await expect(page.getByTestId('auto-sentence')).toHaveText('When any column changes and only if Status is Stuck, post the update "Needs a look"');
  await expect(page.getByTestId('auto-builder').locator('[data-a=absave]')).toBeEnabled();
});

test('Builder: time rules, date arrives (once) and every month on the 1st', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const id = await newBoard(a, 'team', 'Timed test');
  const F = await full(a, id);
  const date = F.columns.find((c: any) => c.type === 'date');
  const { id: iid } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Deadline item' } })).json();
  await a.put(`/api/items/${iid}/values/${date.id}`, { data: { value: '2027-02-01' } });
  await a.patch(`/api/boards/${id}`, { data: { automations: [
    { s: 'When Date arrives, post the update "Deadline today"', on: 'date', col: 'Date', act: 'update', msg: 'Deadline today', live: true, mine: true },
    { s: 'Every month on the 1st, create "Monthly check" in this board', on: 'monthly', msg: 'Monthly check', live: true, mine: true },
  ] } });
  expect((await (await a.post('/api/automations/run', { data: { date: '2027-01-31' } })).json()).done).toBe(0);
  expect((await (await a.post('/api/automations/run', { data: { date: '2027-02-01' } })).json()).done).toBeGreaterThanOrEqual(2);
  expect((await (await a.post('/api/automations/run', { data: { date: '2027-02-01' } })).json()).done).toBe(0); // once
  const ups = (await (await a.get(`/api/items/${iid}/updates`)).json()).updates;
  expect(ups.map((u: any) => u.body)).toEqual(['Deadline today']);
  const F2 = await full(a, id);
  expect(F2.items.filter((i: any) => i.name === 'Monthly check').length).toBe(1);
});

test('starting rules: sales pipeline, payments, projects to Publishing', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const set = async (F: any, iid: number, col: string, label: string) => {
    const c = F.columns.find((x: any) => x.title === col);
    return (await (await a.put(`/api/items/${iid}/values/${c.id}`, { data: { value: c.settings.labels.find((l: any) => l.label === label).id } })).json());
  };
  // Leads: Temperature = Warm -> Opportunities
  const leads = await full(a, (await boardByKey(a, 'crm-leads')).id);
  const { id: lead } = await (await a.post(`/api/boards/${leads.board.id}/items`, { data: { group_id: leads.groups[0].id, name: 'Warm lead test' } })).json();
  const LC = (t: string) => leads.columns.find((c: any) => c.title === t).id;
  await a.put(`/api/items/${lead}/values/${LC('Company')}`, { data: { value: 'Pebble Co' } });
  await a.put(`/api/items/${lead}/values/${LC('Follow up')}`, { data: { value: '2027-01-20' } });
  expect((await set(leads, lead, 'Temperature', 'Warm')).automation.done[0]).toBe('When Temperature changes to Warm, move item to Opportunities');
  const opp = await full(a, (await boardByKey(a, 'crm-opp')).id);
  expect(opp.items.some((i: any) => i.id === lead)).toBe(true);
  // the company name and the follow-up date carry over
  const oi = opp.items.find((i: any) => i.id === lead), OC = (t: string) => opp.columns.find((c: any) => c.title === t).id;
  expect(oi.values[OC('Company')]).toBe('Pebble Co');
  expect(oi.values[OC('Follow up date')]).toBe('2027-01-20');
  // Opportunities: Stage = Won -> Won Deals
  expect((await set(opp, lead, 'Stage', 'Won')).automation.done[0]).toBe('When Stage changes to Won, move item to Won Deals');
  // Finalized payments: Fully Paid -> archive
  const fin = await full(a, (await boardByKey(a, 'finpay')).id);
  const { id: fp } = await (await a.post(`/api/boards/${fin.board.id}/items`, { data: { group_id: fin.groups[0].id, name: 'Paid test' } })).json();
  expect((await set(fin, fp, 'Status', 'Fully Paid')).automation.done.length).toBe(1);
  // All Payments: date arrives and Status is Not Paid -> notify the admins "Payment due"
  const all = await full(a, (await boardByKey(a, 'allpay')).id);
  const { id: ap } = await (await a.post(`/api/boards/${all.board.id}/items`, { data: { group_id: all.groups[0].id, name: 'Due test' } })).json();
  await a.put(`/api/items/${ap}/values/${all.columns.find((c: any) => c.title === 'Date').id}`, { data: { value: '2027-03-15' } });
  await set(all, ap, 'Status', 'Not Paid');
  expect((await (await a.post('/api/automations/run', { data: { date: '2027-03-15' } })).json()).done).toBeGreaterThanOrEqual(1);
  // project board: Done in "Project Wrap-up" -> Publishing, "Waiting for approval"
  const { id: pb } = await (await a.post('/api/projects', { data: { name: 'Rule test project', tpl: 'project' } })).json();
  const P = await full(a, pb);
  const wrap = P.groups.find((g: any) => /wrap-up/i.test(g.name));
  const it = P.items.find((i: any) => i.group_id === wrap.id);
  await set(P, it.id, 'Status', 'Done');
  const pub = await full(a, (await boardByKey(a, 'publishing')).id);
  const moved = pub.items.find((i: any) => i.id === it.id);
  expect(pub.groups.find((g: any) => g.id === moved.group_id).name).toBe('Waiting for approval');
});
