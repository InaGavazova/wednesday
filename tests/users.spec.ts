import { test, expect } from '@playwright/test';
import { loginOk, apiAs } from './helpers.js';

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('Users panel: invite a designer and an agent', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  await loginOk(page);
  await page.goto('/#pg-users');
  await expect(page.getByTestId('users-table')).toContainText('Test Member');
  // Invite person modal (department, role, schedule, access)
  await page.locator('[data-a=invopen]').click();
  const m = page.getByTestId('invite');
  await m.locator('#nu-name').fill('Casey Designer');
  await m.locator('#nu-email').fill('casey@test.local');
  await expect(m.locator('select')).toHaveCount(0);
  await m.locator('[data-a=invdep][data-v=Design]').click();
  await m.locator('[data-a=invjob][data-v=designer]').click();
  await expect(m.locator('#nu-name')).toHaveValue('Casey Designer');
  const projWs = (await (await a.get('/api/workspaces')).json()).workspaces.find((w: any) => w.key === 'projects');
  await m.locator(`[data-a=invlvl][data-v="w${projWs.id}|edit"]`).click();
  await m.locator('[data-a=nuadd]').click();
  await expect(m).toContainText('is invited');
  await expect(m.locator('#invpw')).not.toBeEmpty();
  const pw = (await m.locator('#invpw').textContent())!.trim();
  await expect(m).toContainText('Casey Schedule');
  await m.locator('[data-a=lecancel]').last().click();
  await expect(page.getByTestId('users-table')).toContainText('Casey Designer');
  const { users } = await (await a.get('/api/users')).json();
  const casey = users.find((u: any) => u.email === 'casey@test.local');
  expect(casey).toMatchObject({ department: 'Design', job: 'designer' });
  // access + own schedule
  const perms = (await (await a.get(`/api/permissions?user_id=${casey.id}`)).json()).permissions;
  expect(perms).toContainEqual({ workspace_id: projWs.id, board_id: null, level: 'edit' });
  const mctx = await apiAs(baseURL!, 'casey@test.local', pw);
  expect((await (await mctx.get('/api/me')).json()).user.must_change_password).toBe(1);
  expect((await mctx.post('/api/me/password', { data: { current: pw, next: 'casey-new-pass-1' } })).ok()).toBe(true);
  const mtree = (await (await mctx.get('/api/workspaces')).json()).workspaces;
  const sched = mtree.flatMap((w: any) => w.boards).find((b: any) => b.name === 'Casey Schedule');
  expect(sched.level).toBe('edit');
  // Department multi-select (grey pills)
  const tr = page.getByTestId('users-table').locator('tr', { hasText: 'Casey Designer' });
  await tr.locator('[data-a=udep]').click();
  await page.locator('#pop [data-a=udepok]', { hasText: 'Marketing' }).click();
  await expect(tr.locator('.gpill')).toHaveText(['Design', 'Marketing']);
  await page.keyboard.press('Escape');
  expect((await (await a.get('/api/users')).json()).users.find((u: any) => u.id === casey.id).department).toBe('Design, Marketing');

  await page.locator('[data-a=invopen]').click();
  await m.locator('#nu-name').fill('Robo Helper');
  await m.locator('#nu-email').fill('robo@test.local');
  await m.locator('[data-a=invkind][data-v=agent]').click();
  await m.locator('[data-a=nuadd]').click();
  await expect(m).toContainText('is invited');
  await m.locator('[data-a=lecancel]').last().click();
  await expect(page.getByTestId('users-table').locator('tr', { hasText: 'Robo Helper' })).toContainText('Agent');
  await page.locator('.side').getByRole('button', { name: 'Agents' }).click();
  await expect(page.locator('#main')).toContainText('Robo Helper');
});

test('Profile: photo, name and start page; the photo shows instead of initials', async ({ page }) => {
  await loginOk(page, 'member@test.local', 'member-pass-1');
  await page.locator('.who').click();
  await expect(page.locator('h1')).toContainText('Profile');
  await page.locator('#pphoto').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('#toast')).toContainText('Photo saved');
  await expect(page.locator('.who img.av')).toBeVisible();
  await page.locator('#pname').fill('Test Member');
  await page.locator('[data-a=psave]').click();
  await expect(page.locator('#toast')).toContainText('Profile saved');
  const src = await page.locator('.who img.av').getAttribute('src');
  expect((await page.request.get(src!)).status()).toBe(200);
});
