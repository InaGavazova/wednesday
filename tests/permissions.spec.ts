import { test, expect } from '@playwright/test';
import { apiAs, boardByKey, full, userId } from './helpers.js';

test('schedules: the owner edits their own, everybody else only looks, even with edit on Projects', async ({ baseURL }) => {
  const a = await apiAs(baseURL!), m = await apiAs(baseURL!, 'member@test.local', 'member-pass-1');
  const me = await userId(a, 'member@test.local');
  const proj = (await (await a.get('/api/workspaces')).json()).workspaces.find((w: any) => w.key === 'projects');
  await a.put('/api/permissions', { data: { user_id: me, workspace_id: proj.id, board_id: null, level: 'edit' } });
  const boards = (await (await m.get('/api/workspaces')).json()).workspaces.flatMap((w: any) => w.boards);
  expect(boards.find((b: any) => b.key === 's-u1').level).toBe('view');
  expect(boards.find((b: any) => b.key === `s-u${me}`).level).toBe('edit');
  expect(boards.find((b: any) => b.key === 'register').level).toBe('edit');
  for (const [key, code] of [['s-u1', 403], [`s-u${me}`, 200]] as const) {
    const s = await boardByKey(a, key), F = await full(a, s.id);
    expect((await m.post(`/api/boards/${s.id}/items`, { data: { group_id: F.groups[0].id, name: 'try' } })).status(), key).toBe(code);
  }
});

test('archived boards are listed only for people who can open them', async ({ baseURL }) => {
  const a = await apiAs(baseURL!), m = await apiAs(baseURL!, 'member@test.local', 'member-pass-1');
  const fin = await boardByKey(a, 'cashflow');
  await a.patch(`/api/boards/${fin.id}`, { data: { archived: true } });
  const has = async (c: typeof a) => (await (await c.get('/api/archived-boards')).json()).boards.some((b: any) => b.id === fin.id);
  expect(await has(a)).toBe(true);
  expect(await has(m)).toBe(false);
  await a.patch(`/api/boards/${fin.id}`, { data: { archived: false } });
});
