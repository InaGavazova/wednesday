import { expect, type Page, request as pwRequest, type APIRequestContext } from '@playwright/test';

export async function login(page: Page, email = 'admin@test.local', password = 'admin-pass-1') {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}
export async function loginOk(page: Page, email = 'admin@test.local', password = 'admin-pass-1') {
  await login(page, email, password);
  await expect(page.getByTestId('who')).toBeVisible();
}
export async function apiAs(baseURL: string, email = 'admin@test.local', password = 'admin-pass-1'): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL });
  const r = await ctx.post('/api/login', { data: { email, password } });
  expect(r.ok()).toBeTruthy();
  return ctx;
}
export async function boardByKey(a: APIRequestContext, key: string) {
  const { workspaces } = await (await a.get('/api/workspaces')).json();
  for (const w of workspaces) for (const b of w.boards) if (b.key === key) return b as { id: number; workspace_id: number; name: string };
  throw new Error('no board ' + key);
}
export async function full(a: APIRequestContext, id: number) {
  return (await a.get(`/api/boards/${id}/full`)).json();
}
export async function newBoard(a: APIRequestContext, wsKey: string, name: string) {
  const { workspaces } = await (await a.get('/api/workspaces')).json();
  const w = workspaces.find((x: any) => x.key === wsKey);
  return (await (await a.post('/api/boards', { data: { workspace_id: w.id, name } })).json()).id as number;
}
export async function userId(a: APIRequestContext, email: string) {
  const { users } = await (await a.get('/api/users')).json();
  return users.find((u: any) => u.email === email).id as number;
}
