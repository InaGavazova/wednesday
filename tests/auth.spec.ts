import { test, expect, request as pwRequest } from '@playwright/test';
import { login, loginOk, apiAs, newBoard, userId } from './helpers.js';

test('wrong password is refused', async ({ page }) => {
  await login(page, 'admin@test.local', 'nope');
  await expect(page.getByTestId('login-error')).toHaveText('Wrong email or password');
});

test('admin lands on My work and the workspace dropdown lists every workspace with its emoji', async ({ page }) => {
  await loginOk(page);
  await expect(page.locator('h1')).toHaveText('My work');
  await expect(page.locator('#top')).toBeVisible(); // hidden on login, back after it
  await expect(page.locator('.logo')).toHaveText('Wednesday');
  await page.getByRole('button', { name: 'Workspace', exact: true }).click();
  const names = await page.locator('#pop [data-a=wsgo]').evaluateAll(els => els.map(e => `${e.querySelector('.wsi2')?.textContent} ${e.querySelector('span:last-child')?.textContent}`));
  expect(names).toEqual(['🚀 Projects', '👋 Team', '🤝 Sales', '💰 Finance', '📣 Marketing', '📦 Archive', '🛠️ Admin']);
  // no Admin section in the other sidebars; the Admin workspace lists the admin pages
  await expect(page.locator('.side h4')).toHaveCount(0);
  await expect(page.locator('.side [data-id=pg-users]')).toHaveCount(0);
  await page.locator('#pop [data-a=wsgo][data-k=admin]').click();
  await expect(page.locator('h1')).toContainText('Users');
  await expect(page.locator('.side [data-id]')).toHaveCount(await page.locator('.side [data-id]').count());
  for (const p of ['pg-branding', 'pg-users', 'pg-perms', 'pg-wspaces', 'pg-autos', 'pg-templates', 'pg-agents']) await expect(page.locator(`.side [data-id=${p}]`)).toBeVisible();
  await expect(page.locator('.wsbtn')).toContainText('Admin');
});

test('member sees only Projects and Team (Knowledge Hub), no Admin section', async ({ page }) => {
  await loginOk(page, 'member@test.local', 'member-pass-1');
  await page.getByRole('button', { name: 'Workspace', exact: true }).click();
  // members also see Team / Knowledge Hub (view)
  await expect(page.locator('#pop [data-a=wsgo]')).toHaveCount(2);
  await expect(page.locator('.side h4')).toHaveCount(0);
});

test('first login forces a password change', async ({ page }) => {
  await login(page, 'new@test.local', 'first-pass-1');
  await expect(page.getByText('Choose your own password')).toBeVisible();
  await expect(page.locator('#top')).toBeHidden(); // same look as login
  await expect(page.locator('.auth-page .logo span')).toBeVisible();
  await page.getByLabel('Current password').fill('first-pass-1');
  await page.getByLabel('New password').fill('my-new-pass-1');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByTestId('who')).toHaveText('New Person');
  await page.getByRole('button', { name: 'Log out' }).click();
  await loginOk(page, 'new@test.local', 'my-new-pass-1');
});

test('API refuses data before the password change', async ({ baseURL }) => {
  const admin = await apiAs(baseURL!);
  const made = await (await admin.post('/api/users', { data: { name: 'Fresh', email: 'fresh@test.local' } })).json();
  const ctx = await pwRequest.newContext({ baseURL });
  await ctx.post('/api/login', { data: { email: 'fresh@test.local', password: made.temporaryPassword } });
  expect((await ctx.get('/api/workspaces')).status()).toBe(403);
});

test('rights: one board only, view vs edit, whole workspace', async ({ baseURL }) => {
  const admin = await apiAs(baseURL!);
  const { workspaces } = await (await admin.get('/api/workspaces')).json();
  const mgmt = workspaces.find((w: any) => w.key === 'sales');
  const b1 = await newBoard(admin, 'sales', 'Rights A');
  const b2 = mgmt.boards[0].id;
  const member = await userId(admin, 'member@test.local');
  const m = await apiAs(baseURL!, 'member@test.local', 'member-pass-1');
  expect((await m.get(`/api/boards/${b1}`)).status()).toBe(403);

  await admin.put('/api/permissions', { data: { user_id: member, workspace_id: mgmt.id, board_id: b1, level: 'view' } });
  let ws = (await (await m.get('/api/workspaces')).json()).workspaces.find((w: any) => w.key === 'sales');
  expect(ws.boards.map((b: any) => b.name)).toEqual(['Rights A']);
  expect((await m.get(`/api/boards/${b2}`)).status()).toBe(403);
  expect((await m.patch(`/api/boards/${b1}`, { data: { name: 'x' } })).status()).toBe(403);

  await admin.put('/api/permissions', { data: { user_id: member, workspace_id: mgmt.id, board_id: b1, level: 'edit' } });
  expect((await m.patch(`/api/boards/${b1}`, { data: { name: 'Rights A' } })).ok()).toBeTruthy();
  expect((await m.delete(`/api/boards/${b1}`)).status()).toBe(403);

  await admin.put('/api/permissions', { data: { user_id: member, workspace_id: mgmt.id, board_id: null, level: 'view' } });
  ws = (await (await m.get('/api/workspaces')).json()).workspaces.find((w: any) => w.key === 'sales');
  expect(ws.boards.length).toBeGreaterThan(5);

  await admin.put('/api/permissions', { data: { user_id: member, workspace_id: mgmt.id, board_id: null, level: 'none' } });
  await admin.put('/api/permissions', { data: { user_id: member, workspace_id: mgmt.id, board_id: b1, level: 'none' } });
  ws = (await (await m.get('/api/workspaces')).json()).workspaces.find((w: any) => w.key === 'sales');
  expect(ws).toBeUndefined();
  expect((await m.post('/api/users', { data: { name: 'x', email: 'x@x.x' } })).status()).toBe(403);
});

test('Permissions page changes a workspace right', async ({ page, baseURL }) => {
  await loginOk(page);
  await page.goto('/#pg-perms');
  const row = page.getByTestId('perm-table').locator('tr', { hasText: 'Test Member' });
  await row.getByRole('button', { name: 'Sales access for Test Member' }).click();
  await Promise.all([page.waitForResponse('/api/permissions'), page.locator('#pop button', { hasText: 'view' }).click()]);
  const m = await apiAs(baseURL!, 'member@test.local', 'member-pass-1');
  const ws = (await (await m.get('/api/workspaces')).json()).workspaces.map((w: any) => w.key);
  expect(ws).toContain('sales');
});

test('change password page looks like login; Cancel brings the top bar back', async ({ page }) => {
  await loginOk(page);
  await page.goto('/#account');
  await expect(page.getByRole('heading', { name: 'Change password' })).toBeVisible();
  await expect(page.locator('#top')).toBeHidden();
  await expect(page.locator('.auth-page .logo span')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#top')).toBeVisible();
  await expect(page.locator('.side')).toBeVisible();
});
