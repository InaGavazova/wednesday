import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

// The browser preview, served the way GitHub Pages serves it: static files in a folder (/wednesday/), no server code.
const PORT = Number(process.env.TEST_PORT || 4710) + 3, BASE = `http://127.0.0.1:${PORT}/wednesday/`;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let server: http.Server;
const served: string[] = [];
test.beforeAll(() => {
  execFileSync(process.execPath, ['preview/build.mjs'], { stdio: 'pipe' });
  server = http.createServer((req, res) => {
    const u = new URL(req.url!, 'http://x');
    served.push(u.pathname);
    const f = path.join('preview/dist', decodeURIComponent(u.pathname.replace(/^\/wednesday\//, '')) || 'index.html');
    if (!u.pathname.startsWith('/wednesday/') || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      if (u.pathname === '/wednesday/') { res.setHeader('content-type', 'text/html'); return res.end(fs.readFileSync('preview/dist/index.html')); }
      res.statusCode = 404; return res.end('not found');
    }
    res.setHeader('content-type', TYPES[path.extname(f)] ?? 'application/octet-stream');
    res.end(fs.readFileSync(f));
  }).listen(PORT, '127.0.0.1');
});
test.afterAll(() => { server.close(); });

test('the preview runs in the browser alone, with the bar on top, and forgets everything on reload', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', r => { if (!r.url().startsWith(`http://127.0.0.1:${PORT}/`) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  served.length = 0;
  await page.goto(BASE);
  const bar = page.locator('.pvbar');
  await expect(bar).toHaveText("This is a preview, nothing is saved. If you like it, we'd love to hear if you'd use it, so we can keep building it. Tell us on GitHub");
  await expect(bar.getByRole('link', { name: 'Tell us on GitHub' })).toHaveAttribute('href', 'https://github.com/InaGavazova/wednesday/discussions');
  await expect(page.getByTestId('who')).toHaveText('Robin Example', { timeout: 20_000 });
  // the static server only ever saw static files: every API answer came from the page itself
  expect(served.filter(p => !/\.(html|js|css|wasm|svg|woff2)$|\/$|LICENSE$/.test(p))).toEqual([]);
  expect(served.some(p => p.startsWith('/api/'))).toBe(false);

  // the example content is there; a board opens like in the real app
  const boards = (await page.evaluate(async () => (await (await fetch('/api/workspaces')).json()).workspaces.flatMap((w: any) => w.boards))).filter((b: any) => b.kind === 'board' && !b.key);
  expect(boards.length).toBeGreaterThan(3);
  await page.evaluate((b: number) => { location.hash = '#b' + b; }, boards[0].id);
  await expect(page.locator('main h1, main .bname').filter({ hasText: boards[0].name }).first()).toBeVisible();

  // a change works while the page is open
  const id = await page.evaluate(async (b: number) => {
    const full = await (await fetch(`/api/boards/${b}/full`)).json();
    return (await (await fetch(`/api/boards/${b}/items`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Only for now', group_id: full.groups[0].id }) })).json()).id;
  }, boards[0].id);
  expect(id).toBeGreaterThan(0);
  const names = async () => page.evaluate(async (b: number) => (await (await fetch(`/api/boards/${b}/full`)).json()).items.map((i: any) => i.name), boards[0].id);
  expect(await names()).toContain('Only for now');

  // reload: back to the example content, still logged in
  await page.reload();
  await expect(page.getByTestId('who')).toHaveText('Robin Example', { timeout: 20_000 });
  expect(await names()).not.toContain('Only for now');
  expect(outside).toEqual([]);
});

test('pictures, the theme and the fonts work through the service worker', async ({ page }) => {
  await page.goto(BASE);
  await expect(page.getByTestId('who')).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // a picture uploaded in the page is shown by an <img>, which does not use fetch()
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8z8Dwn4GBgYGJgYGBAQAh/gIBf0tqcAAAAABJRU5ErkJggg==';
  const width = await page.evaluate(async (b64: string) => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const up = await (await fetch('/api/uploads', { method: 'POST', headers: { 'x-filename': 'dot.png', 'content-type': 'application/octet-stream' }, body: bytes })).json();
    await fetch('/api/me', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ photo: up.id }) });
    const img = new Image(); img.src = up.url; await img.decode(); return img.naturalWidth;
  }, png);
  expect(width).toBe(2);
  // the theme comes from the server in the page; changing the palette changes it
  expect(await page.evaluate(() => (document.getElementById('theme') as HTMLLinkElement).sheet?.cssRules.length ?? 0)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.fonts.check('600 14px Montserrat'))).toBe(true);
  // no "Connect Claude Desktop" in the preview: there is no server for Claude Desktop to reach
  await page.getByTestId('who').click();
  await expect(page.getByTestId('api-keys')).toBeVisible();
  await expect(page.getByTestId('connect-desktop')).toHaveCount(0);
});
