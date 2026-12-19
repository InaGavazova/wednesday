import { test, expect } from '@playwright/test';
import { apiAs, boardByKey, full } from './helpers.js';

test('Team workspace: every member edits it; what a member adds is theirs', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const m = await apiAs(baseURL!, 'member@test.local', 'member-pass-1');
  const me = (await (await m.get('/api/me')).json()).user;
  const team = (await (await m.get('/api/workspaces')).json()).workspaces.find((w: any) => w.key === 'team');
  expect(team.boards.map((b: any) => b.key)).toEqual(expect.arrayContaining(['tasks', 'hub', 'timeoff']));
  expect(team.boards.every((b: any) => b.level === 'edit')).toBe(true);
  for (const [key, col] of [['tasks', 'Task owner'], ['hub', 'Added by'], ['timeoff', 'People']]) {
    const b = await boardByKey(a, key), f = await full(m, b.id);
    const { id } = await (await m.post(`/api/boards/${b.id}/items`, { data: { group_id: f.groups[0].id, name: 'Mine' } })).json();
    expect((await full(a, b.id)).items.find((i: any) => i.id === id).values[f.columns.find((c: any) => c.title === col).id], key).toEqual([me.id]);
  }
});
