import { test, expect } from '@playwright/test';
import { apiAs, userId } from './helpers.js';

test('a new person gets a schedule and the access chosen in the invite; an agent does not see Team', async ({ baseURL }) => {
  const a = await apiAs(baseURL!);
  const ws = (await (await a.get('/api/workspaces')).json()).workspaces;
  const sales = ws.find((w: any) => w.key === 'sales');
  const made = await (await a.post('/api/users', { data: { name: 'Kim Example', email: 'kim@test.local', department: 'Sales', schedule: true, access: [{ workspace_id: sales.id, level: 'view' }] } })).json();
  expect(made.schedule).toBeTruthy();
  const k = await apiAs(baseURL!, 'kim@test.local', made.temporaryPassword);
  await k.post('/api/me/password', { data: { current: made.temporaryPassword, next: 'kim-own-pass-1' } });
  const tree = (await (await k.get('/api/workspaces')).json()).workspaces;
  expect(tree.find((w: any) => w.key === 'sales').level).toBe('view');
  expect(tree.flatMap((w: any) => w.boards).find((b: any) => b.id === made.schedule)).toMatchObject({ name: 'Kim Schedule', level: 'edit' });
  const id = await userId(a, 'kim@test.local');
  await a.patch(`/api/users/${id}`, { data: { kind: 'agent' } });
  expect((await (await k.get('/api/workspaces')).json()).workspaces.some((w: any) => w.key === 'team')).toBe(false);
});
