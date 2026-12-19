import { test, expect } from '@playwright/test';
import { loginOk } from './helpers.js';

test('health endpoint responds', async ({ request }) => {
  const r = await request.get('/api/health');
  expect(r.ok()).toBeTruthy();
  expect((await r.json()).ok).toBe(true);
});

test('login page: name, logo and form, without the top bar; nothing is loaded from other sites', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on('request', r => { if (!r.url().startsWith(baseURL!) && !r.url().startsWith('data:')) outside.push(r.url()); });
  await page.goto('/');
  await expect(page).toHaveTitle('Wednesday');
  await expect(page.locator('#top')).toBeHidden();
  await expect(page.locator('.auth-page .logo')).toHaveText('Wednesday');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await loginOk(page);
  await expect(page.locator('.logo img')).toHaveCount(0); // the name is the logo
  await expect(page.locator('.logo span')).toHaveCSS('background-image', /underline\.svg/);
  expect((await page.request.get('/underline.svg')).headers()['content-type']).toContain('image/svg');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.locator('.auth-page .logo')).toBeVisible();
  await expect(page.locator('#top')).toBeHidden();
  expect(outside).toEqual([]);
});

test('API needs a login', async ({ request }) => {
  expect((await request.get('/api/workspaces')).status()).toBe(401);
});
