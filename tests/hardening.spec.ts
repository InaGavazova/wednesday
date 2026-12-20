import { test, expect, request as pwRequest } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { safeLink } from '../src/shared/links.js';
import { loginOk, apiAs, boardByKey, full, newBoard, userId } from './helpers.js';

const EVIL = `red"><img src=x onerror="document.title='X'">`;
const member = (baseURL: string) => apiAs(baseURL, 'member@test.local', 'member-pass-1');
/** A board that the member edits. */
async function membersBoard(baseURL: string, name: string) {
  const a = await apiAs(baseURL), id = await newBoard(a, 'team', name);
  return { a, m: await member(baseURL), id, F: await full(a, id) };
}

test('connected boards: nothing from a board without access, however the link is made', async ({ baseURL }) => {
  const { a, m, id, F } = await membersBoard(baseURL!, 'Relations');
  const secret = await boardByKey(a, 'cashflow'), C = await full(a, secret.id);
  const { id: row } = await (await a.post(`/api/boards/${secret.id}/items`, { data: { group_id: C.groups[0].id, name: 'Secret row' } })).json();
  await a.put(`/api/items/${row}/values/${C.columns.find((c: any) => c.title === 'Income').id}`, { data: { value: 9400 } });
  const relation = { type: 'board_relation', title: 'R', settings: { board_id: secret.id } };
  // the member cannot connect a column, not when making it and not later
  expect((await m.post(`/api/boards/${id}/columns`, { data: relation })).status()).toBe(403);
  expect((await m.post(`/api/boards/${id}/columns`, { data: { ...relation, settings: { board_key: 'cashflow' } } })).status()).toBe(403);
  const { id: empty } = await (await m.post(`/api/boards/${id}/columns`, { data: { type: 'board_relation', title: 'E' } })).json();
  expect((await m.patch(`/api/columns/${empty}`, { data: { settings: { board_id: secret.id } } })).status()).toBe(403);
  // an admin did: the member still cannot add values, and does not see the admin's
  const { id: rel } = await (await a.post(`/api/boards/${id}/columns`, { data: relation })).json();
  const { id: mir } = await (await a.post(`/api/boards/${id}/columns`, { data: { type: 'mirror', title: 'M', settings: { rel, col: 'Income' } } })).json();
  const { id: mine } = await (await m.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Mine', values: { [rel]: [row], [mir]: 'x' } } })).json();
  expect((await full(a, id)).items.find((i: any) => i.id === mine).values[rel]).toBeUndefined();
  expect((await m.put(`/api/items/${mine}/values/${rel}`, { data: { value: [row] } })).status()).toBe(403);
  expect((await a.put(`/api/items/${mine}/values/${rel}`, { data: { value: [row] } })).status()).toBe(200);
  const forAdmin = await full(a, id), forMember = await full(m, id);
  expect(forAdmin.linked[row].name).toBe('Secret row');
  expect(forAdmin.items.find((i: any) => i.id === mine).values[mir]).toBe(9400);
  expect(JSON.stringify(forMember)).not.toMatch(/Secret row|9400/);
  // an item from another board than the connected one is refused as well
  const { id: onOwn } = await (await a.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Wrong', values: { [rel]: [mine] } } })).json();
  expect((await full(a, id)).items.find((i: any) => i.id === onOwn).values[rel]).toBeUndefined();
});

test('colours, units, labels and filters cannot carry code into a page', async ({ page, baseURL }) => {
  const { a, m, id, F } = await membersBoard(baseURL!, 'Colours');
  const g = F.groups[0].id, st = F.columns.find((c: any) => c.type === 'status');
  expect((await m.patch(`/api/groups/${g}`, { data: { color: EVIL } })).status()).toBe(400);
  expect((await m.patch(`/api/groups/${g}`, { data: { color: '#ff642e' } })).status()).toBe(200);
  await m.post(`/api/boards/${id}/groups`, { data: { name: 'New', color: EVIL } });
  await m.patch(`/api/columns/${st.id}`, { data: { settings: { color: EVIL, onload: EVIL, labels: [{ id: 1, label: EVIL, color: EVIL }, { id: `2"${EVIL}`, label: 'x', color: '#00c875' }] } } });
  const { id: num } = await (await m.post(`/api/boards/${id}/columns`, { data: { type: 'numbers', title: 'N', settings: { unit: EVIL } } })).json();
  await m.post(`/api/boards/${id}/items`, { data: { group_id: g, name: EVIL, values: { [num]: 5, [st.id]: 1 } } });
  await m.patch(`/api/boards/${id}`, { data: { views: [{ n: 'Main table', t: 'table', filters: [{ col: num, op: 'gt', val: 1, x: EVIL }] }, { n: EVIL, t: 'kanban', col: 'Status' }, { n: 'Cards', t: 'hub' }] } });
  const now = await full(a, id), s = now.columns.find((c: any) => c.id === st.id).settings;
  expect(s).toEqual({ labels: [{ id: 1, label: EVIL, color: '#c4c4c4' }] });
  expect(now.groups.every((x: any) => /^#[0-9a-f]{6}$/i.test(x.color))).toBe(true);
  expect(now.board.views[0].filters).toEqual([{ col: num, op: 'gt', val: 1 }]);
  await loginOk(page);
  await page.goto(`/#b${id}`);
  for (let i = 0; i < 3; i++) {
    await page.locator('.tab').nth(i).click();
    await expect(page.locator('#main')).toContainText('onerror');
    await expect(page.locator('#main img[src=x]')).toHaveCount(0);
  }
  await page.locator('.tab').first().click();
  await page.locator('tr[data-i] td.st').first().click();
  await expect(page.locator('#pop .lblk').first()).toBeVisible();
  await page.goto('/#pg-mywork');
  await expect(page.locator('img[src=x]')).toHaveCount(0);
  expect(await page.title()).toBe('Wednesday');
});

test('uploaded files: only known types open in the browser', async ({ baseURL }) => {
  const { m, F } = await membersBoard(baseURL!, 'File types');
  const item = (await (await m.post(`/api/boards/${F.board.id}/items`, { data: { name: 'Files', group_id: F.groups[0].id } })).json()).id;
  const open = async (name: string) => {
    const { url } = await (await m.post('/api/uploads', { data: Buffer.from('<html xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script></html>'), headers: { 'x-filename': name, 'content-type': 'application/octet-stream' } })).json();
    await m.post(`/api/items/${item}/updates`, { data: { body: `[[file:${url.split('/').pop()}|${name}]]` } });
    const h = (await m.get(url)).headers();
    return [h['content-disposition'].split(';')[0], h['content-type'], h['x-content-type-options']];
  };
  for (const n of ['a.xhtml', 'a.xht', 'a.shtml', 'a.xsl', 'a.html', 'a.HTM', 'a.svg', 'a.xml', 'a.js', 'a.mjs', 'a.constructor', 'a.anything', 'noextension'])
    expect(await open(n), n).toEqual(['attachment', 'application/octet-stream', 'nosniff']);
  expect(await open('a.png')).toEqual(['inline', 'image/png', 'nosniff']);
  expect(await open('a.txt')).toEqual(['inline', 'text/plain; charset=utf-8', 'nosniff']);
  expect((await open('a.PDF')).slice(0, 2)).toEqual(['inline', 'application/pdf']);
});

test('links: only http, https and mailto', async ({ page, baseURL }) => {
  const { m, id, F } = await membersBoard(baseURL!, 'Links');
  const col = async (type: string) => (await (await m.post(`/api/boards/${id}/columns`, { data: { type, title: type } })).json()).id;
  const link = await col('link'), file = await col('file');
  const { id: it } = await (await m.post(`/api/boards/${id}/items`, { data: { group_id: F.groups[0].id, name: 'Row' } })).json();
  const put = async (c: number, value: unknown) => (await m.put(`/api/items/${it}/values/${c}`, { data: { value } })).status();
  for (const url of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'vbscript:x']) {
    expect(await put(link, { url, text: '' }), url).toBe(400);
    expect(await put(file, [{ name: 'f', url }]), url).toBe(400);
  }
  for (const url of ['https://example.com/a', 'http://example.com', 'mailto:kim@example.com', 'example.com/a', 'localhost:3000/a']) expect(await put(link, { url, text: '' }), url).toBe(200);
  // without a scheme the address gets one, so a "port" cannot hide code
  for (const [url, kept] of [['javascript:1,alert(1)', 'https://javascript:1,alert(1)'], ['javascript:1/alert(1)', 'https://javascript:1/alert(1)'], ['java\tscript:1,alert(1)', 'https://javascript:1,alert(1)'], ['localhost:3000/x', 'http://localhost:3000/x'],
    ['192.168.1.5:8080/x', 'http://192.168.1.5:8080/x'], ['example.com/a', 'https://example.com/a'], ['HTTPS://example.com', 'HTTPS://example.com'], ['/api/files/x', '/api/files/x']]) {
    expect(await put(link, { url, text: '' }), url).toBe(200);
    expect((await full(m, id)).items.find((i: any) => i.id === it).values[link].url).toBe(kept);
    expect(safeLink(kept)).toBe(kept);
  }
  // second lock: a bad address that is already in the database is drawn as "#"
  const db = new DatabaseSync('data/test.db'); db.exec('PRAGMA busy_timeout = 3000');
  const store = (c: number, v: unknown) => db.prepare('INSERT OR REPLACE INTO item_values (item_id, column_id, value) VALUES (?, ?, ?)').run(it, c, JSON.stringify(v));
  store(link, { url: 'java\nscript:alert(1)', text: 'bad link' }); store(file, [{ name: 'bad file', url: 'data:text/html,x' }, { name: 'sly file', url: 'javascript:1,alert(1)' }, { name: 'local file', url: 'localhost:3000/x' }, { name: 'good file', url: '/api/files/x' }]); db.close();
  await loginOk(page);
  await page.goto(`/#b${id}`);
  await expect(page.locator('a', { hasText: 'bad link' })).toHaveAttribute('href', '#');
  await expect(page.locator('a', { hasText: 'bad file' })).toHaveAttribute('href', '#');
  await expect(page.locator('a', { hasText: 'sly file' })).toHaveAttribute('href', 'https://javascript:1,alert(1)');
  await expect(page.locator('a', { hasText: 'local file' })).toHaveAttribute('href', 'http://localhost:3000/x');
  await expect(page.locator('a', { hasText: 'good file' })).toHaveAttribute('href', '/api/files/x');
});

test('client link: the server makes the key, and Stop sharing ends it', async ({ page, request, baseURL }) => {
  const { a, m, id } = await membersBoard(baseURL!, 'Own key');
  const key = 'a'.repeat(32);
  await m.patch(`/api/boards/${id}`, { data: { meta: { share: key, open_add: true, person: 1, project: { src_item: 1 }, pin: 'Main table' } } });
  expect((await request.get(`/share/${key}`)).status()).toBe(404);
  const meta = (await full(a, id)).board.meta;
  expect(meta.pin).toBe('Main table');
  for (const k of ['share', 'open_add', 'person', 'project']) expect(meta[k], k).toBeUndefined();
  const { id: pid } = await (await a.post('/api/projects', { data: { name: 'Shared project', tpl: 'simple' } })).json();
  const { url } = await (await a.post(`/api/boards/${pid}/share`)).json();
  expect((await request.get(url)).status()).toBe(200);
  expect((await request.delete(`/api/boards/${pid}/share`)).status()).toBe(401);
  await loginOk(page);
  await page.goto(`/#b${pid}`);
  await page.locator('.tab', { hasText: 'Gantt' }).click();
  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await page.locator('#pop [data-a=pcok]').click();
  await expect(page.locator('#toast')).toContainText('The link no longer works');
  await expect(page.getByRole('button', { name: 'Stop sharing' })).toHaveCount(0);
  expect((await request.get(url)).status()).toBe(404);
  expect((await request.get(url + '/chart')).status()).toBe(404);
  expect((await (await a.post(`/api/boards/${pid}/share`)).json()).url).not.toBe(url);
});

test('boards the app needs are deleted by an admin only', async ({ baseURL }) => {
  const a = await apiAs(baseURL!), m = await member(baseURL!);
  const reg = await boardByKey(a, 'register'), me = await userId(a, 'member@test.local');
  await a.put('/api/permissions', { data: { user_id: me, workspace_id: reg.workspace_id, board_id: null, level: 'edit' } });
  expect((await m.delete(`/api/boards/${reg.id}`)).status()).toBe(403);
  expect((await m.delete(`/api/boards/${await newBoard(m, 'projects', 'Mine to delete')}`)).status()).toBe(200);
});

test('broken requests get a short answer without details of the server', async ({ baseURL }) => {
  const c = await pwRequest.newContext({ baseURL });
  const m = await member(baseURL!);
  const answers = [
    await c.get('/api/me', { headers: { cookie: 'wednesday_session=%' } }),
    await c.post('/api/login', { data: '{"email":', headers: { 'content-type': 'application/json' } }),
    await c.get('/api/files/%E0%A4%A'),
    await m.post('/api/uploads', { data: Buffer.from('x'), headers: { 'x-filename': '%', 'content-type': 'application/octet-stream' } }),
    await m.post('/api/bugs', { data: { text: 'x'.repeat(3_000_000) } }),
  ];
  expect(answers.map(r => r.status())).toEqual([401, 400, 400, 400, 413]);
  for (const r of answers) expect(await r.text()).not.toMatch(/node_modules|\.ts|\.js|at \w|\/home/);
});

test('a port that is taken gives a clear message', async ({ baseURL }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wed-port-')), port = new URL(baseURL!).port;
  const env: NodeJS.ProcessEnv = { ...process.env, DB_FILE: path.join(dir, 'w.db'), PORT: port, HOST: '127.0.0.1' };
  delete env.SEED_TEST_USERS;
  const p = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], { env });
  let err = ''; p.stderr.on('data', d => { err += d; });
  expect(await new Promise(r => p.on('close', r))).toBe(1);
  expect(err).toContain(`Port ${port} is already used by another program`);
  expect(err).not.toContain('EADDRINUSE');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('in a container: the setup link has the public address, one proxy is trusted by number, a stop is clean', async ({ baseURL }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wed-box-')), port = Number(new URL(baseURL!).port) + 1, file = path.join(dir, 't.db');
  const started: ReturnType<typeof spawn>[] = [];
  const run = async (extra: Record<string, string>) => {
    const env: NodeJS.ProcessEnv = { ...process.env, COOKIE_SECURE: '', SETUP_CODE: '', ...extra, DB_FILE: file, UPLOAD_DIR: path.join(dir, 'up'), PORT: String(port), HOST: '0.0.0.0' };
    const p = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], { env });
    started.push(p);
    let log = ''; p.stdout.on('data', d => { log += d; });
    await expect.poll(() => log, { timeout: 20_000 }).toContain('Wednesday is running on');
    return { log: () => log, stop: async () => { const t = Date.now(), end = new Promise(r => p.on('close', r)); p.kill('SIGTERM'); return { code: await end, ms: Date.now() - t }; } };
  };
  const url = `http://127.0.0.1:${port}`;
  const login = (c: Awaited<ReturnType<typeof pwRequest.newContext>>, ip: string, email: string, password: string) => c.post('/api/login', { data: { email, password }, headers: { 'X-Forwarded-For': ip, 'X-Forwarded-Proto': 'https' } });
  const statuses = async (trust: string) => {
    const s = await run({ SEED_TEST_USERS: '1', TRUST_PROXY: trust });
    const c = await pwRequest.newContext({ baseURL: url });
    // ten wrong passwords from one visitor who also sends a made-up address in front
    for (let i = 0; i < 10; i++) await login(c, `1.2.3.${i}, 203.0.113.5`, `nobody${i}@test.local`, 'wrong');
    const same = await login(c, '9.9.9.9, 203.0.113.5', 'x@test.local', 'wrong'), other = await login(c, '203.0.113.6', 'admin@test.local', 'admin-pass-1');
    const open = await c.get('/api/me'); // leaves a kept-alive connection behind
    await s.stop().then(r => { expect(r.code).toBe(0); expect(r.ms).toBeLessThan(5000); });
    await c.dispose();
    return { same: same.status(), other: other.status(), secure: /Secure/.test(other.headers()['set-cookie'] ?? ''), me: open.status() };
  };
  try {
    const first = await run({ SEED_TEST_USERS: '', PUBLIC_URL: 'http://127.0.0.1:4100/' });
    await expect.poll(first.log).toContain('http://127.0.0.1:4100/#setup=');
    expect((await first.stop()).code).toBe(0);
    expect(fs.existsSync(file + '-wal')).toBe(false); // the database was closed properly
    expect(await statuses('1')).toMatchObject({ same: 429, other: 200, secure: true });
    // nobody trusted: the made-up address and https are ignored, so everyone counts as one visitor
    expect(await statuses('0')).toMatchObject({ same: 429, other: 429, secure: false });
  } finally { for (const p of started) p.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('TZ decides which day is today, also when it is another day in UTC', async ({ baseURL }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wed-tz-')), port = Number(new URL(baseURL!).port) + 1, url = `http://127.0.0.1:${port}`;
  // 14 hours ahead or 12 behind: one of the two always has another date than UTC
  const now = new Date(), TZ = now.getUTCHours() >= 12 ? 'Pacific/Kiritimati' : 'Etc/GMT+12';
  const there = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  expect(there).not.toBe(now.toISOString().slice(0, 10));
  const env: NodeJS.ProcessEnv = { ...process.env, TZ, SEED_TEST_USERS: '1', COOKIE_SECURE: '0', DB_FILE: path.join(dir, 't.db'), UPLOAD_DIR: path.join(dir, 'up'), PORT: String(port), HOST: '127.0.0.1' };
  const p = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], { env });
  try {
    let log = ''; p.stdout.on('data', d => { log += d; });
    await expect.poll(() => log, { timeout: 20_000 }).toContain('Wednesday is running on');
    const a = await apiAs(url);
    expect((await (await a.get('/api/mywork')).json()).today).toBe(there);
    // a rule that fills in today's date
    const { id } = await (await a.post('/api/projects', { data: { name: 'Far away', tpl: 'simple' } })).json();
    const { id: dateCol } = await (await a.post(`/api/boards/${id}/columns`, { data: { title: 'Started', type: 'date' } })).json();
    await a.patch(`/api/boards/${id}`, { data: { automations: [{ s: 'stamp', on: 'create', act: 'set', tcol: 'Started', live: true, mine: true }] } });
    const before = await full(a, id);
    const made = await (await a.post(`/api/boards/${id}/items`, { data: { name: 'Stamped', group_id: before.groups[0].id } })).json();
    const stamped = JSON.stringify((await full(a, id)).items.find((i: any) => i.name === 'Stamped'));
    expect(stamped, JSON.stringify(made)).toContain(there);
    expect(dateCol).toBeTruthy();
    // the line for today in the client link: exactly on a step that is today
    const when = before.columns.find((c: any) => c.type === 'timeline' && !c.is_subitem) ?? before.columns.find((c: any) => c.type === 'date');
    const step = before.items[0];
    await a.put(`/api/items/${step.id}/values/${when.id}`, { data: { value: when.type === 'timeline' ? { from: there, to: there } : there } });
    const share = await (await a.post(`/api/boards/${id}/share`)).json();
    const chart = await (await a.get(share.url + '/chart')).text();
    expect(chart).toContain('class="tdl" style="left:35px"');
  } finally { p.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an uploaded file opens only for people who can see where it is attached', async ({ baseURL }) => {
  const a = await apiAs(baseURL!), m = await member(baseURL!);
  const up = async (c: typeof a, name = 'a.txt') => (await (await c.post('/api/uploads', { data: Buffer.from('secret'), headers: { 'x-filename': name, 'content-type': 'application/octet-stream' } })).json()) as { id: string; url: string };
  const see = async (c: typeof a, f: { url: string }) => (await c.get(f.url)).status();
  const board = async (ws: string, name: string) => {
    const F = await full(a, await newBoard(a, ws, name));
    const { id: item } = await (await a.post(`/api/boards/${F.board.id}/items`, { data: { name: 'Row', group_id: F.groups[0].id } })).json();
    const col = async (type: string) => (await (await a.post(`/api/boards/${F.board.id}/columns`, { data: { type, title: type } })).json()).id as number;
    return { id: F.board.id as number, group: F.groups[0].id as number, item: item as number, file: await col('file'), link: await col('link') };
  };
  const hidden = await board('finance', 'Hidden files'), open = await board('team', 'Open files');
  expect((await m.get(`/api/boards/${hidden.id}/full`)).status()).toBe(403);
  const say = (c: typeof a, item: number, f: { id: string }) => c.post(`/api/items/${item}/updates`, { data: { body: `Look [[file:${f.id}|a.txt]]` } });
  const cell = (c: typeof a, item: number, col: number, value: unknown) => c.put(`/api/items/${item}/values/${col}`, { data: { value } });

  // not attached anywhere: nobody, not even the person who sent it
  const loose = await up(m);
  expect([await see(m, loose), await see(a, loose)]).toEqual([404, 404]);

  // in an update, a file column and a link column: whoever sees the board
  const inUpdate = await up(a), inFile = await up(a), inLink = await up(a);
  await say(a, hidden.item, inUpdate);
  await cell(a, hidden.item, hidden.file, [{ name: 'a', url: inFile.url + '?n=a.txt' }]);
  await cell(a, hidden.item, hidden.link, { url: inLink.url, text: 'a' });
  for (const f of [inUpdate, inFile, inLink]) expect([await see(a, f), await see(m, f)]).toEqual([200, 404]);
  const shared = await up(m);
  expect((await say(m, open.item, shared)).status()).toBe(200);
  expect([await see(a, shared), await see(m, shared)]).toEqual([200, 200]);

  // knowing the address is not enough: it cannot be attached to a place of one's own
  const png = await up(a, 'x.png');
  await say(a, hidden.item, png);
  expect((await say(m, open.item, png)).status()).toBe(404);
  expect((await m.post(`/api/items/${open.item}/updates`, { data: { body: `x ${baseURL}${png.url}zz` } })).status()).toBe(404);
  expect((await cell(m, open.item, open.file, [{ name: 'x', url: png.url }])).status()).toBe(404);
  expect((await cell(m, open.item, open.link, { url: png.url, text: 'x' })).status()).toBe(404);
  await m.post(`/api/boards/${open.id}/items`, { data: { name: 'Sly', group_id: open.group, values: { [open.file]: [{ name: 'x', url: png.url }] } } });
  expect((await m.post('/api/bugs', { data: { text: 'x', files: [{ id: png.id, name: 'x' }] } })).status()).toBe(404);
  expect((await m.patch('/api/me', { data: { photo: png.id } })).status()).toBe(404);
  const stem = png.id.slice(0, 32);
  for (const t of ['x\b' + stem, 'x\f' + stem, 'x\u0001' + stem, 'abc' + stem, stem + 'abc', 'a'.repeat(40) + stem + '0'.repeat(40), '\\u00' + stem]) {
    expect((await say(m, open.item, { id: t })).status(), JSON.stringify(t)).toBe(404);
    expect((await m.post(`/api/items/${open.item}/updates`, { data: { body: t } })).status(), JSON.stringify(t)).toBe(404);
    expect((await cell(m, open.item, open.file, [{ name: t, url: 'https://example.com' }])).status(), JSON.stringify(t)).toBe(404);
    expect((await cell(m, open.item, open.link, { url: 'https://example.com', text: t })).status(), JSON.stringify(t)).toBe(404);
  }
  // not by changing the type of a column either: its labels become links
  const { id: st } = await (await m.post(`/api/boards/${open.id}/columns`, { data: { type: 'status', title: 'Sly', settings: {} } })).json();
  await m.patch(`/api/columns/${st}`, { data: { settings: { labels: [{ id: 1, label: `https://example.com/${stem}`, color: '#579BFC' }, { id: 2, label: 'https://example.com/fine', color: '#579BFC' }] } } });
  const { id: row2 } = await (await m.post(`/api/boards/${open.id}/items`, { data: { name: 'Fine', group_id: open.group } })).json();
  expect((await cell(m, open.item, st, 1)).status()).toBe(200);
  expect((await cell(m, row2, st, 2)).status()).toBe(200);
  expect((await m.patch(`/api/columns/${st}`, { data: { type: 'link' } })).status()).toBe(200);
  const rows = (await full(m, open.id)).items;
  expect(rows.find((i: any) => i.id === row2).values[st]).toEqual({ url: 'https://example.com/fine', text: '' });
  expect(rows.find((i: any) => i.id === open.item).values[st]).toBeUndefined();
  expect([await see(a, png), await see(m, png)]).toEqual([200, 404]);

  // a second place, on a board the member sees, opens it
  await say(a, open.item, png);
  expect(await see(m, png)).toBe(200);

  // bug pictures and profile photos: everyone who is logged in, and nobody else
  const bug = await up(m, 'b.png'), face = await up(a, 'c.png'), before = (await (await a.get('/api/me')).json()).user.photo;
  await m.post('/api/bugs', { data: { text: 'With a picture', files: [{ id: bug.id, name: 'b.png' }] } });
  await a.patch('/api/me', { data: { photo: face.id } });
  for (const f of [bug, face]) expect([await see(a, f), await see(m, f), await see(await pwRequest.newContext({ baseURL }), f)]).toEqual([200, 200, 401]);
  await a.patch('/api/me', { data: { photo: before } });
  expect(await see(m, face)).toBe(404);

  // the attachment is gone: so is the file
  const ups = (await (await m.get(`/api/items/${open.item}/updates`)).json()).updates;
  await m.delete(`/api/updates/${ups.find((u: any) => u.body.includes(shared.id)).id}`);
  expect(await see(m, shared)).toBe(404);
});

test('errors: a short general answer, the details only in the log', async ({ baseURL }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wed-err-')), port = Number(new URL(baseURL!).port) + 1, file = path.join(dir, 't.db');
  const env: NodeJS.ProcessEnv = { ...process.env, SEED_TEST_USERS: '1', COOKIE_SECURE: '0', DB_FILE: file, UPLOAD_DIR: path.join(dir, 'up'), PORT: String(port), HOST: '127.0.0.1' };
  delete env.NODE_ENV; // Express shows stack traces outside production by itself
  const p = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], { env });
  try {
    let out = '', err = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    await expect.poll(() => out, { timeout: 20_000 }).toContain('Wednesday is running on');
    const c = await pwRequest.newContext({ baseURL: `http://127.0.0.1:${port}` });
    for (const data of ['{"email":', '[1', 'nonsense']) {
      const r = await c.post('/api/login', { data: Buffer.from(data), headers: { 'content-type': 'application/json' } });
      expect([r.status(), await r.json()], data).toEqual([400, { error: 'The request could not be read' }]);
    }
    const a = await apiAs(`http://127.0.0.1:${port}`);
    const db = new DatabaseSync(file); db.exec('PRAGMA foreign_keys = OFF; DROP TABLE bugs'); db.close();
    const r = await a.get('/api/bugs/count');
    expect([r.status(), await r.json()]).toEqual([500, { error: 'Something went wrong on the server' }]);
    await expect.poll(() => err).toContain('no such table: bugs');
    expect(err).toContain('bugs.ts'); // the stack trace is in the log
  } finally { p.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test.describe('text that the server itself turns into a cell does not open a file', () => {
  type Api = Awaited<ReturnType<typeof apiAs>>;
  let dir: string, url: string, p: ReturnType<typeof spawn>, a: Api, m: Api, file: string, address: string;
  const see = async (c: Api) => (await c.get(`/api/files/${file}`)).status();
  const column = async (board: number, type: string, title: string, settings = {}) => (await (await m.post(`/api/boards/${board}/columns`, { data: { type, title, settings } })).json()).id as number;
  const item = async (c: Api, board: number, group: number, name: string) => (await (await c.post(`/api/boards/${board}/items`, { data: { name, group_id: group } })).json()).id as number;
  const set = (c: Api, id: number, col: number, value: unknown) => c.put(`/api/items/${id}/values/${col}`, { data: { value } });
  const turn = async (col: number, type: string) => expect((await m.patch(`/api/columns/${col}`, { data: { type } })).status()).toBe(200);
  const cellOf = async (board: number, id: number, col: number) => (await full(a, board)).items.find((i: any) => i.id === id)?.values[col];

  test.beforeAll(async ({ baseURL }) => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wed-cell-'));
    const port = Number(new URL(baseURL!).port) + 1;
    url = `http://127.0.0.1:${port}`;
    p = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], { env: { ...process.env, SEED_TEST_USERS: '1', COOKIE_SECURE: '0', DB_FILE: path.join(dir, 't.db'), UPLOAD_DIR: path.join(dir, 'up'), PORT: String(port), HOST: '127.0.0.1' } });
    let log = ''; p.stdout!.on('data', d => { log += d; });
    await expect.poll(() => log, { timeout: 20_000 }).toContain('Wednesday is running on');
    a = await apiAs(url); m = await member(url);
  });
  test.afterAll(() => { p.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  test.beforeEach(async () => { // a file on a board that the member cannot see
    const hidden = await full(a, await newBoard(a, 'finance', 'Hidden'));
    file = (await (await a.post('/api/uploads', { data: Buffer.from('secret'), headers: { 'x-filename': 'a.txt', 'content-type': 'application/octet-stream' } })).json()).id;
    address = `https://example.com/${file.slice(0, 32)}`;
    const row = await item(a, hidden.board.id, hidden.groups[0].id, 'Row');
    await a.post(`/api/items/${row}/updates`, { data: { body: `[[file:${file}|a.txt]]` } });
    expect([await see(a), await see(m)]).toEqual([200, 404]);
  });

  test('a label that becomes text and then a link', async () => {
    const F = await full(a, await newBoard(a, 'team', 'Types')), id = await item(m, F.board.id, F.groups[0].id, 'Row'), fine = await item(m, F.board.id, F.groups[0].id, 'Fine');
    for (const [type, settings, v] of [
      ['status', { labels: [{ id: 1, label: address, color: '#579BFC' }, { id: 2, label: 'https://example.com/fine', color: '#579BFC' }] }, (n: number) => n],
      ['dropdown', { options: [{ id: 1, label: address }, { id: 2, label: 'https://example.com/fine' }] }, (n: number) => [n]]] as const) {
      for (const steps of [['link'], ['text', 'link'], ['long_text', 'text', 'link']]) {
        const col = await column(F.board.id, type, type, settings);
        expect((await set(m, id, col, v(1))).status()).toBe(200);
        expect((await set(m, fine, col, v(2))).status()).toBe(200);
        for (const s of steps) await turn(col, s);
        expect(await see(m), `${type} > ${steps.join(' > ')}`).toBe(404);
        expect(await cellOf(F.board.id, id, col)).toBeUndefined();
        expect(await cellOf(F.board.id, fine, col)).toEqual({ url: 'https://example.com/fine', text: '' });
        await m.delete(`/api/columns/${col}`);
      }
    }
  });

  test('undo after the column got another type', async () => {
    const F = await full(a, await newBoard(a, 'team', 'Undo')), id = await item(m, F.board.id, F.groups[0].id, 'Row');
    const { id: g2 } = await (await m.post(`/api/boards/${F.board.id}/groups`, { data: { name: 'Second' } })).json();
    const col = await column(F.board.id, 'status', 'Sly', { labels: [{ id: 1, label: address, color: '#579BFC' }] });
    await set(m, id, col, 1);
    await turn(col, 'text');
    const { undo } = await (await m.patch(`/api/items/${id}`, { data: { group_id: g2 } })).json();
    expect(undo).toBeTruthy();
    await set(m, id, col, null);
    await turn(col, 'link');
    expect((await m.post(`/api/undo/${undo}`)).status()).toBe(200);
    expect(await see(m)).toBe(404);
    expect(await cellOf(F.board.id, id, col)).toBeUndefined();
  });

  test('the name of a register row on its way to All Payments', async () => {
    const me = await userId(a, 'member@test.local'), reg = await boardByKey(a, 'register'), pay = await boardByKey(a, 'allpay');
    for (const b of [reg, pay]) await a.put('/api/permissions', { data: { user_id: me, workspace_id: b.workspace_id, board_id: b.id, level: 'edit' } });
    const R = await full(m, reg.id), P0 = await full(m, pay.id), col = P0.columns.find((c: any) => c.title === 'Project').id;
    await item(m, reg.id, R.groups[0].id, '7000 | Usual name');
    expect((await full(m, pay.id)).items.some((i: any) => i.values[col] === 'Usual name')).toBe(true);
    await turn(col, 'link');
    const row = await item(m, reg.id, R.groups[0].id, `7001 | ${address}`);
    expect(await see(m)).toBe(404);
    await set(m, row, R.columns.find((c: any) => c.title === 'Project name').id, address);
    expect(await see(m)).toBe(404);
  });

  test('a file people may see stays when its row moves, comes back or is copied', async () => {
    const A = await full(a, await newBoard(a, 'team', 'From')), B = await full(a, await newBoard(a, 'team', 'To'));
    const own = (await (await m.post('/api/uploads', { data: Buffer.from('mine'), headers: { 'x-filename': 'b.txt', 'content-type': 'application/octet-stream' } })).json()).url;
    const id = await item(m, A.board.id, A.groups[0].id, 'Row'), files = [{ name: 'b', url: own }], link = { url: own, text: 'b' };
    const [af, al, bf, bl] = [await column(A.board.id, 'file', 'Docs'), await column(A.board.id, 'link', 'Web'), await column(B.board.id, 'file', 'Docs'), await column(B.board.id, 'link', 'Web')];
    await set(m, id, af, files); await set(m, id, al, link);
    const copy = (await (await a.post(`/api/boards/${A.board.id}/duplicate`, { data: { name: 'Copy' } })).json()).id;
    const { undo } = await (await m.patch(`/api/items/${id}`, { data: { board_id: B.board.id } })).json();
    expect([await cellOf(B.board.id, id, bf), await cellOf(B.board.id, id, bl)]).toEqual([files, link]);
    expect((await m.post(`/api/undo/${undo}`)).status()).toBe(200);
    expect([await cellOf(A.board.id, id, af), await cellOf(A.board.id, id, al)]).toEqual([files, link]);
    expect((await m.get(own)).status()).toBe(200);
    const C = await full(a, copy), docs = C.columns.find((c: any) => c.title === 'Docs').id;
    expect(C.items.some((i: any) => JSON.stringify(i.values[docs]) === JSON.stringify(files))).toBe(true);
  });
});
