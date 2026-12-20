import { test, expect } from '@playwright/test';
import { loginOk, apiAs } from './helpers.js';

const B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG = Buffer.from(B64, 'base64');

test('bug panel: add with a picture or a paste, expand one row, reply, change status, close', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await loginOk(page);
  const btn = page.getByTestId('bug-button'), panel = page.locator('#bugs');
  expect(await page.locator('#top [data-testid=bug-button] + [data-testid=bell]').count()).toBe(1);
  const n0 = Number(await page.getByTestId('bug-count').count() ? await page.getByTestId('bug-count').textContent() : 0);
  await btn.click();
  await expect(panel).toContainText(`${n0} open`);
  const r = (await panel.boundingBox())!, b = (await btn.boundingBox())!, vp = page.viewportSize()!;
  expect(r.width).toBe(400);
  expect(r.y).toBeGreaterThan(b.y + b.height);
  expect(r.x + r.width).toBeLessThanOrEqual(vp.width);
  // text or a picture is required
  await page.getByRole('button', { name: 'Add bug' }).click();
  await expect(page.locator('#toast')).toContainText('Write what went wrong or add a picture');
  await page.locator('#bugtext').fill('First <b>bug</b> on the calendar');
  await page.locator('#bugfile').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('#bugpics img')).toHaveCount(1);
  await expect.poll(() => page.locator('#bugpics img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1); // shown before it is sent
  await expect(page.locator('#bugtext')).toHaveValue('First <b>bug</b> on the calendar');
  await page.getByRole('button', { name: 'Add bug' }).click();
  await expect(page.getByTestId('bug-count')).toHaveText(String(n0 + 1));
  // only a pasted picture
  await page.locator('#bugtext').evaluate((el, b64) => {
    const d = new DataTransfer();
    d.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  }, B64);
  await expect(page.locator('#bugpics img')).toHaveCount(1);
  await page.getByRole('button', { name: 'Add bug' }).click();
  await expect(page.getByTestId('bug-count')).toHaveText(String(n0 + 2));
  // newest first; one row open at a time
  const rows = panel.locator('.bug');
  await expect(rows.nth(1).locator('.bugt')).toHaveText('First <b>bug</b> on the calendar');
  await rows.nth(0).locator('.bugrow').click();
  await rows.nth(1).locator('.bugrow').click();
  await expect(panel.locator('.bugd')).toHaveCount(1);
  await expect.poll(() => rows.nth(1).locator('.bugd a img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);
  await rows.nth(1).getByRole('button', { name: 'Reply' }).click();
  await page.locator('#bugreply').fill('It happens to me too');
  await rows.nth(1).getByRole('button', { name: 'Send' }).click();
  await expect(rows.nth(1).locator('.bugr')).toContainText('It happens to me too');
  await rows.nth(1).getByRole('button', { name: 'Mark in progress' }).click();
  await expect(page.getByTestId('bug-count')).toHaveText(String(n0 + 1));
  await panel.getByRole('button', { name: /^In progress \(/ }).click();
  const moved = rows.filter({ hasText: 'on the calendar' });
  await moved.locator('.bugrow').click();
  await moved.getByRole('button', { name: 'Mark fixed' }).click();
  await panel.getByRole('button', { name: /^Fixed \(/ }).click();
  await expect(moved.locator('.bugst')).toHaveText('Fixed');
  // Esc and a click outside close it
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await btn.click();
  await expect(panel).toBeVisible();
  await page.locator('h1').click();
  await expect(panel).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('bugs: login needed, everyone changes the status, only the author or an admin deletes, admins are notified', async ({ request, baseURL, page }) => {
  for (const [m, u] of [['get', '/api/bugs'], ['get', '/api/bugs/count'], ['post', '/api/bugs'], ['patch', '/api/bugs/1'], ['delete', '/api/bugs/1'], ['post', '/api/bugs/1/replies']] as const)
    expect((await request[m](u)).status(), `${m} ${u}`).toBe(401);
  const a = await apiAs(baseURL!), m = await apiAs(baseURL!, 'member@test.local', 'member-pass-1');
  const mk = async (c: typeof a, text: string) => (await (await c.post('/api/bugs', { data: { text } })).json()).id;
  const ofAdmin = await mk(a, 'From the admin'), ofMember = await mk(m, 'From the member');
  expect((await m.patch(`/api/bugs/${ofAdmin}`, { data: { status: 'fixed' } })).status()).toBe(200);
  expect((await m.patch(`/api/bugs/${ofAdmin}`, { data: { status: 'gone' } })).status()).toBe(400);
  expect((await m.post(`/api/bugs/${ofAdmin}/replies`, { data: { text: 'Thanks' } })).status()).toBe(200);
  expect((await m.post(`/api/bugs/${ofAdmin}/replies`, { data: { text: ' ' } })).status()).toBe(400);
  expect((await m.delete(`/api/bugs/${ofAdmin}`)).status()).toBe(403);
  expect((await m.delete(`/api/bugs/${ofMember}`)).status()).toBe(200);
  expect((await a.delete(`/api/bugs/${ofAdmin}`)).status()).toBe(200);
  expect((await a.patch('/api/bugs/999999', { data: { status: 'open' } })).status()).toBe(404);
  // pictures only, and only uploaded ones
  for (const files of [[{ id: '../../etc/passwd', name: 'x' }], [{ id: 'a'.repeat(32) + '.png', name: 'x' }], 'x'])
    expect((await m.post('/api/bugs', { data: { text: 'x', files } })).status()).toBe(400);
  const { notifications } = await (await a.get('/api/notifications')).json();
  expect(notifications.find((n: any) => n.kind === 'bug').text).toBe('Test Member reported a bug: From the member');
  expect(notifications.some((n: any) => n.text.includes('From the admin'))).toBe(false);
  // the notification opens the panel
  await loginOk(page);
  await page.getByTestId('bell').click();
  await page.locator('#pop .nrow', { hasText: 'reported a bug: From the member' }).click();
  await expect(page.locator('#bugs')).toBeVisible();
});
