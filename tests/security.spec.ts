import { test, expect, request as pwRequest } from '@playwright/test';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apiAs } from './helpers.js';
import { FailLimiter } from '../src/server/limiter.js';

// Every test uses its own client IP (X-Forwarded-For from loopback = the proxy),
// so a blocked one does not lock out the other specs.
const from = (baseURL: string, ip: string) => pwRequest.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ip } });
const person = async (baseURL: string, email: string) => {
  const a = await apiAs(baseURL);
  const out = await (await a.post('/api/users', { data: { name: 'Sec ' + email.split('@')[0], email, role: 'member' } })).json();
  return { a, id: out.id as number, pw: out.temporaryPassword as string };
};
const start = (cwd: string, env: Record<string, string>) => {
  const e: NodeJS.ProcessEnv = { ...process.env, ...env };
  for (const k of ['COOKIE_SECURE', 'DB_FILE', 'SEED_TEST_USERS']) if (!(k in env)) delete e[k];
  return spawn(process.execPath, ['--import', pathToFileURL(path.resolve('node_modules/tsx/dist/loader.mjs')).href, path.resolve('src/server/index.ts')], { cwd, env: e });
};

test('429 after 10 wrong passwords, per email from any IP; the right password is not checked; a good login resets the email', async ({ baseURL }) => {
  const { pw } = await person(baseURL!, 'limit@test.local');
  const bad = async (ip: string) => (await (await from(baseURL!, ip)).post('/api/login', { data: { email: 'LIMIT@test.local ', password: 'nope' } }));
  for (let i = 0; i < 9; i++) expect((await bad(`10.1.0.${i}`)).status()).toBe(401);
  const c = await from(baseURL!, '10.1.1.1');
  expect((await c.post('/api/login', { data: { email: 'limit@test.local', password: pw } })).status()).toBe(200); // resets the email
  for (let i = 0; i < 10; i++) expect((await bad(`10.1.2.${i}`)).status()).toBe(401);
  const r = await c.post('/api/login', { data: { email: 'limit@test.local', password: pw } });
  expect(r.status()).toBe(429);
  expect(Number(r.headers()['retry-after'])).toBeGreaterThan(800);
  expect((await r.json()).error).toBe('Too many attempts, try again in 15 minutes');
});

test('429 after 10 wrong passwords from one IP, whatever the email; other IPs go on', async ({ baseURL }) => {
  const c = await from(baseURL!, '10.2.0.1');
  for (let i = 0; i < 10; i++) expect((await c.post('/api/login', { data: { email: `nobody${i}@test.local`, password: 'x' } })).status()).toBe(401);
  const good = { data: { email: 'admin@test.local', password: 'admin-pass-1' } };
  expect((await c.post('/api/login', good)).status()).toBe(429);
  expect((await (await from(baseURL!, '10.2.0.2')).post('/api/login', good)).status()).toBe(200);
});

test('limiter: the window slides, 15 minutes after the first failure one more try is free', () => {
  const l = new FailLimiter(), t = 1e12;
  for (let i = 0; i < 10; i++) { expect(l.wait('1', 'a@b', t + i * 1000)).toBe(0); l.fail('1', 'a@b', t + i * 1000); }
  expect(l.wait('1', 'a@b', t + 9000)).toBe(891);
  expect(l.wait('1', 'a@b', t + 15 * 60e3 + 1)).toBe(0);
  l.ok('A@B ');
  expect(l.wait('2', 'a@b', t + 9000)).toBe(0);
});

test('changing the password ends the other sessions; wrong current passwords are limited too', async ({ baseURL }) => {
  const { pw } = await person(baseURL!, 'sess@test.local');
  const one = await from(baseURL!, '10.3.0.1'), two = await from(baseURL!, '10.3.0.2');
  for (const c of [one, two]) expect((await c.post('/api/login', { data: { email: 'sess@test.local', password: pw } })).status()).toBe(200);
  expect((await one.post('/api/me/password', { data: { current: pw, next: 'a-new-pass-1' } })).status()).toBe(200);
  expect((await one.get('/api/me')).status()).toBe(200);
  expect((await two.get('/api/me')).status()).toBe(401);
  for (let i = 0; i < 10; i++) expect((await one.post('/api/me/password', { data: { current: 'wrong', next: 'another-pass-1' } })).status()).toBe(400);
  expect((await one.post('/api/me/password', { data: { current: 'a-new-pass-1', next: 'another-pass-1' } })).status()).toBe(429);
});

test('a temporary password expires after 7 days; a reset gives a new one; agents are exempt', async ({ baseURL }) => {
  const { a, id, pw } = await person(baseURL!, 'temp@test.local');
  const c = await from(baseURL!, '10.4.0.1');
  const go = (password: string) => c.post('/api/login', { data: { email: 'temp@test.local', password } });
  const age = (d: number) => { const db = new DatabaseSync('data/test.db'); db.exec('PRAGMA busy_timeout = 3000'); db.prepare("UPDATE users SET temp_password_at = datetime('now', ?) WHERE id = ?").run(`-${d} days`, id); db.close(); };
  age(6);
  expect((await go(pw)).status()).toBe(200);
  age(8);
  const r = await go(pw);
  expect(r.status()).toBe(401);
  expect((await r.json()).error).toBe('Temporary password expired, ask an admin for a new one');
  expect((await (await go('wrong')).json()).error).toBe('Wrong email or password');
  const { temporaryPassword } = await (await a.patch(`/api/users/${id}`, { data: { resetPassword: true } })).json();
  expect((await go(temporaryPassword)).status()).toBe(200);
  age(8);
  expect((await go(temporaryPassword)).status()).toBe(401);
  await a.patch(`/api/users/${id}`, { data: { kind: 'agent' } });
  expect((await go(temporaryPassword)).status()).toBe(200);
  // an own password does not expire
  await a.patch(`/api/users/${id}`, { data: { kind: 'person' } });
  expect((await c.post('/api/me/password', { data: { current: temporaryPassword, next: 'my-own-pass-1' } })).status()).toBe(200);
  expect((await go('my-own-pass-1')).status()).toBe(200);
});

test('security headers on pages, API, errors and the share page', async ({ request }) => {
  for (const u of ['/', '/app.js', '/api/health', '/api/workspaces', '/api/nothing', '/share/none']) {
    const h = (await request.get(u)).headers();
    expect([h['x-frame-options'], h['x-content-type-options'], h['referrer-policy']], u).toEqual(['DENY', 'nosniff', 'same-origin']);
  }
});

test('the session cookie is HttpOnly and Lax, and Secure over https, also when it is cleared', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wed-sec-')), port = Number(process.env.TEST_PORT || 4710) + 1;
  const p = start(process.cwd(), { SEED_TEST_USERS: '1', DB_FILE: path.join(dir, 't.db'), PORT: String(port) });
  try {
    const c = await pwRequest.newContext({ baseURL: `http://127.0.0.1:${port}`, extraHTTPHeaders: { 'X-Forwarded-Proto': 'https' } });
    await expect.poll(async () => { try { return (await c.get('/api/health')).status(); } catch { return 0; } }, { timeout: 20_000 }).toBe(200);
    const li = await c.post('/api/login', { data: { email: 'admin@test.local', password: 'admin-pass-1' } });
    const lo = await c.post('/api/logout');
    for (const r of [li, lo]) {
      const k = r.headers()['set-cookie'];
      expect(k).toContain('wednesday_session=');
      for (const x of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/']) expect(k).toContain(x);
    }
    // plain http (a local network without certificates): the login still works
    const plain = await pwRequest.newContext({ baseURL: `http://127.0.0.1:${port}` });
    expect((await plain.post('/api/login', { data: { email: 'admin@test.local', password: 'admin-pass-1' } })).headers()['set-cookie']).not.toContain('Secure');
    expect((await plain.get('/api/me')).status()).toBe(200);
  } finally { p.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('refuses to start with test users on the live database', async () => {
  // in an empty folder, so a broken guard could never touch the real data/wednesday.db
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wed-live-'));
  try {
    for (const env of [{}, { DB_FILE: 'data/wednesday.db' }, { DB_FILE: path.join(dir, 'data/../data/wednesday.db') }] as Record<string, string>[]) {
      const p = start(dir, { SEED_TEST_USERS: '1', PORT: String(Number(process.env.TEST_PORT || 4710) + 2), ...env });
      let err = ''; p.stderr.on('data', d => { err += d; });
      const t = setTimeout(() => p.kill(), 15_000);
      const code = await new Promise(r => p.on('close', r));
      clearTimeout(t);
      expect(code).toBe(1);
      expect(err).toContain('Refusing to start');
      expect(fs.existsSync(path.join(dir, 'data/wednesday.db'))).toBe(false);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
