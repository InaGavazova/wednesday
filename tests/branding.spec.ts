import { test, expect } from '@playwright/test';
import { contrast, customPalette, PALETTES } from '../src/shared/palettes.js';
import { loginOk, apiAs } from './helpers.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test.afterEach(async ({ baseURL }) => { // the other tests expect the default look
  const a = await apiAs(baseURL!);
  await a.delete('/api/branding/logo');
  await a.patch('/api/branding', { data: { name: 'Wednesday', palette: 'butter', lang: 'en' } });
});

test('Branding: name, palette and logo change at once, also on the login page', async ({ page, baseURL }) => {
  await loginOk(page);
  await page.goto('/#pg-branding');
  await page.locator('#brname').fill('Pebble <b>Works');
  await page.locator('[data-a=brname]').click();
  await expect(page.locator('#top .logo')).toHaveText('Pebble <b>Works');
  await expect(page).toHaveTitle('Pebble <b>Works');
  await page.locator('[data-a=bpal][data-k=lavender]').click();
  await expect(page.locator('[data-a=bpal][data-k=lavender]')).toHaveClass(/on/);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase())).toBe(PALETTES.lavender.accent);
  await page.locator('#brlogo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('#top .logo img')).toHaveAttribute('src', /^\/brand\/logo/);
  await expect(page.locator('#top .logo span')).toHaveCSS('background-image', 'none'); // the line is only for the default logo
  await page.locator('#brlogoonly').check();
  await expect(page.locator('#top .logo')).toHaveText('');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.locator('.auth-page .logo img')).toHaveAttribute('alt', 'Pebble <b>Works');
  expect((await page.request.get(baseURL + '/brand/logo')).headers()['content-type']).toContain('image/png');
});

test('only admins change the branding; bad values are refused', async ({ baseURL }) => {
  const a = await apiAs(baseURL!), m = await apiAs(baseURL!, 'member@test.local', 'member-pass-1');
  expect((await m.get('/api/branding')).status()).toBe(403);
  expect((await m.patch('/api/branding', { data: { name: 'x' } })).status()).toBe(403);
  expect((await m.put('/api/branding/logo', { data: PNG, headers: { 'Content-Type': 'application/octet-stream' } })).status()).toBe(403);
  for (const data of [{ name: '  ' }, { name: 'x'.repeat(41) }, { palette: 'constructor' }, { custom: { accent: 'red;}body{display:none' } }, { lang: '../../package' }])
    expect((await a.patch('/api/branding', { data })).status(), JSON.stringify(data)).toBe(400);
  const put = (data: Buffer) => a.put('/api/branding/logo', { data, headers: { 'Content-Type': 'image/png' } });
  expect((await put(Buffer.from('<html><script>alert(1)</script></html>'))).status()).toBe(400);
  // an SVG with a script is stored, but can never run it
  expect((await put(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).status()).toBe(200);
  const h = (await a.get('/brand/logo')).headers();
  expect(h['content-type']).toContain('image/svg+xml');
  expect(h['content-security-policy']).toContain('sandbox');
});

test('every palette is readable, custom colours too', () => {
  const all = [...Object.values(PALETTES), customPalette({ accent: '#FFFF00', link: '#FFAAAA', ink: '#CCCCCC' }), customPalette({ accent: '#101010', link: '#000000', ink: '#222222' })];
  for (const p of all) {
    for (const k of ['ink', 'link', 'danger', 'mute'] as const) expect(contrast(p[k], '#FFFFFF'), `${p.name} ${k} on white`).toBeGreaterThanOrEqual(4.5);
    for (const k of ['bg', 'accent', 'tint', 'select', 'soft'] as const) expect(contrast(p.ink, p[k]), `${p.name} ink on ${k}`).toBeGreaterThanOrEqual(4.5);
  }
});

test('a long name is shortened on a phone; the menu lies over the page, under the top bar', async ({ page, baseURL }) => {
  const a = await apiAs(baseURL!);
  await page.setViewportSize({ width: 360, height: 640 });
  await loginOk(page);
  const box = async (s: string) => (await page.locator(s).boundingBox())!;
  for (const name of ['Wednesday', 'The Very Long Name Of A Pebble Workshop!']) {
    await a.patch('/api/branding', { data: { name } });
    await page.reload();
    await expect(page.locator('#top .logo span')).toHaveText(name);
    const logo = await box('#top .logo'), bug = await box('[data-testid=bug-button]'), bell = await box('[data-testid=bell]');
    expect(logo.x + logo.width).toBeLessThanOrEqual(bug.x);
    expect(Math.abs(bell.y - bug.y)).toBeLessThan(4); // both stay on the first row
    expect(bell.y).toBeLessThan(20);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  }
  const main = await box('#main'), top = await box('#top');
  await page.locator('[data-a=menu]').click();
  await expect(page.locator('#side')).toBeVisible();
  expect((await box('#side')).y).toBeCloseTo(top.height, 0);
  expect(await box('#main')).toEqual(main);
});
