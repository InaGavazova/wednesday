import { test, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// A brand new installation on its own port and database.
const PORT = Number(process.env.TEST_PORT || 4710) + 3, URL = `http://127.0.0.1:${PORT}`;
let dir: string, p: ChildProcess, log = '';
test.beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wed-setup-'));
  const env: NodeJS.ProcessEnv = { ...process.env, DB_FILE: path.join(dir, 'w.db'), UPLOAD_DIR: path.join(dir, 'up'), PORT: String(PORT), HOST: '127.0.0.1' };
  delete env.SEED_TEST_USERS; delete env.SETUP_CODE;
  p = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], { env });
  p.stdout!.on('data', d => { log += d; });
  await expect.poll(() => log, { timeout: 20_000 }).toContain('#setup=');
});
test.afterAll(() => { p.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test('first run: the link from the log creates the admin, once; then it is a normal login', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  // without the code nobody gets in
  const bad = await page.request.post(URL + '/api/setup', { data: { code: 'guess', name: 'Mallory', email: 'm@example.com', password: 'long-enough' } });
  expect(bad.status()).toBe(403);
  await page.goto(/http\S+#setup=\S+/.exec(log)![0]);
  await page.locator('[name=name]').fill('Robin Example');
  await page.locator('[name=email]').fill('robin@example.com');
  await page.locator('[name=password]').fill('a-long-password');
  await page.locator('[name=system]').fill('Pebble Works');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByTestId('who')).toHaveText('Robin Example');
  await expect(page.locator('#top .logo')).toHaveText('Pebble Works');
  expect(page.url()).not.toContain('setup');
  await expect(page.locator('.side')).toContainText('My schedule');
  await expect(page.locator('.mwt').first()).toContainText('Try dragging this task'); // the example content
  // every board opens without an error
  const { workspaces } = await (await page.request.get(URL + '/api/workspaces')).json();
  for (const b of workspaces.flatMap((w: any) => w.boards).filter((x: any) => x.kind === 'board')) {
    await page.goto(`${URL}/#b${b.id}`);
    await expect(page.locator('h1')).toContainText(b.name);
  }
  expect(errors).toEqual([]);
  const again = await page.request.post(URL + '/api/setup', { data: { code: /#setup=(\S+)/.exec(log)![1], name: 'Second', email: 's@example.com', password: 'long-enough' } });
  expect(again.status()).toBe(409);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});
