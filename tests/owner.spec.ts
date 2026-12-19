import { test, expect } from '@playwright/test';
import { apiAs, newBoard, full, boardByKey, userId } from './helpers.js';

test('a new item belongs to whoever adds it, unless somebody else was given', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const admin = await userId(a, 'admin@test.local'), member = await userId(a, 'member@test.local');
  const id = await newBoard(a, 'marketing', 'Owner default test');
  const f = await full(a, id);
  const oc = f.columns.find((c: any) => c.type === 'people');
  const add = async (data: any) => (await (await a.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, ...data } })).json()).id;
  const own = await add({ name: 'Owned' }), given = await add({ name: 'Given', values: { [oc.id]: [member] } });
  const items = (await full(a, id)).items;
  expect(items.find((i: any) => i.id === own).values[oc.id]).toEqual([admin]);
  expect(items.find((i: any) => i.id === given).values[oc.id]).toEqual([member]);
});

test('an "assign person" rule made in the app keeps the creator too', async ({ baseURL }) => {
  const a = await apiAs(baseURL!), m = await apiAs(baseURL!, 'member@test.local', 'member-pass-1');
  const admin = await userId(a, 'admin@test.local'), member = await userId(a, 'member@test.local');
  const id = await newBoard(a, 'team', 'Assign rule');
  const f = await full(a, id), oc = f.columns.find((c: any) => c.type === 'people');
  await a.patch(`/api/boards/${id}`, { data: { automations: [{ s: 'assign', on: 'create', act: 'set', tcol: oc.title, users: [admin], live: true, mine: true }] } });
  const { id: iid } = await (await m.post(`/api/boards/${id}/items`, { data: { group_id: f.groups[0].id, name: 'By member' } })).json();
  expect((await full(a, id)).items.find((i: any) => i.id === iid).values[oc.id]).toEqual([member, admin]);
});

test('Project Register: "New item" renamed to a number creates the project board and the payment, once', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const reg = await boardByKey(a, 'register');
  const f = await full(a, reg.id);
  const { id } = await (await a.post(`/api/boards/${reg.id}/items`, { data: { group_id: f.groups[0].id, name: 'New item' } })).json();
  expect((await (await a.patch(`/api/items/${id}`, { data: { name: '1777' } })).json()).tree_changed).toBe(true);
  const ap = await full(a, (await boardByKey(a, 'allpay')).id);
  expect(ap.items.map((i: any) => i.name)).toContain('1777');
  expect((await (await a.patch(`/api/items/${id}`, { data: { name: '1777 x' } })).json()).tree_changed).toBe(false);
});
