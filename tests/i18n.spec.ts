import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { loginOk, apiAs } from './helpers.js';

test('a language file in public/locales translates the app; missing texts stay English', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!), file = 'public/locales/xx.json'; // a made-up language, only for this test
  fs.writeFileSync(file, JSON.stringify({ '@language': 'Test language', 'My work': 'MW-xx', 'Log out': 'LO-xx', '{n} items': '{n} xx-items', 'Wrong email or password': 'WRONG-xx' }));
  try {
    await loginOk(page);
    await page.goto('/#pg-branding');
    await page.getByRole('button', { name: 'Language' }).click();
    await page.locator('#pop button', { hasText: 'Test language' }).click();
    await expect(page.getByRole('button', { name: 'LO-xx' })).toBeVisible(); // the page reloads by itself
    await expect(page.locator('html')).toHaveAttribute('lang', 'xx');
    await page.goto('/#pg-mywork');
    await expect(page.locator('h1')).toHaveText('MW-xx');
    await expect(page.getByTestId('mw-overdue')).toContainText('Overdue');
    await page.getByRole('button', { name: 'LO-xx' }).click();
    await page.getByLabel('Email').fill('admin@test.local');
    await page.getByLabel('Password', { exact: true }).fill('nope');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByTestId('login-error')).toHaveText('WRONG-xx');
  } finally {
    fs.rmSync(file, { force: true });
    await a.patch('/api/branding', { data: { lang: 'en' } });
  }
});
