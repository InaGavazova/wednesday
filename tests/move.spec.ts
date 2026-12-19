import { test, expect } from '@playwright/test';
import { apiAs, boardByKey, full, userId } from './helpers.js';

test('moving Client Management -> Opportunities keeps owner, follow-up date and status', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const cm = await boardByKey(a, 'clients'), cr = await boardByKey(a, 'crm-opp');
  const f = await full(a, cm.id);
  const C = (t: string) => f.columns.find((c: any) => c.title === t);
  const member = await userId(a, 'member@test.local');
  const { id } = await (await a.post(`/api/boards/${cm.id}/items`, { data: { group_id: f.groups[0].id, name: 'Move keeps values' } })).json();
  await a.put(`/api/items/${id}/values/${C('People').id}`, { data: { value: [member] } });
  await a.put(`/api/items/${id}/values/${C('Follow up').id}`, { data: { value: '2026-12-20' } });
  const lab = C('Status').settings.labels[0];
  await a.put(`/api/items/${id}/values/${C('Status').id}`, { data: { value: lab.id } });
  expect((await a.patch(`/api/items/${id}`, { data: { board_id: cr.id } })).ok()).toBe(true);
  const g = await full(a, cr.id);
  const T = (t: string) => g.columns.find((c: any) => c.title === t);
  const it = g.items.find((i: any) => i.id === id);
  expect(it.values[T('Owner').id]).toEqual([member]);
  expect(it.values[T('Follow up date').id]).toBe('2026-12-20');
  const st = T('Stage');
  expect(st.settings.labels.find((l: any) => l.id === it.values[st.id]).label).toBe(lab.label);
});
