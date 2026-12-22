import { test, expect, request as pwRequest, type APIRequestContext } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { apiAs, newBoard, full, loginOk } from './helpers.js';

// Its own server: a low limit per key, so the limit can be tested quickly.
let dir: string, url: string, p: ChildProcess, a: APIRequestContext, m: APIRequestContext;
const LIMIT = 150;
test.beforeAll(async ({}, info) => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wed-mcp-'));
  const port = Number(process.env.TEST_PORT || 4710) + 2;
  url = `http://127.0.0.1:${port}`;
  info.setTimeout(60_000);
  p = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], { env: { ...process.env, SEED_TEST_USERS: '1', COOKIE_SECURE: '0', ECB_USD_RATE: '1.08', API_RATE_LIMIT: String(LIMIT), DB_FILE: path.join(dir, 't.db'), UPLOAD_DIR: path.join(dir, 'up'), PORT: String(port), HOST: '127.0.0.1' } });
  let log = ''; p.stdout!.on('data', d => { log += d; });
  await expect.poll(() => log, { timeout: 20_000 }).toContain('Wednesday is running on');
  a = await apiAs(url); m = await apiAs(url, 'member@test.local', 'member-pass-1');
});
test.afterAll(() => { p.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

const newKey = async (c: APIRequestContext, name = 'Agent') => (await (await c.post('/api/keys', { data: { name } })).json()) as { id: number; key: string };
let seq = 0;
async function rpc(key: string | null, method: string, params?: unknown, headers: Record<string, string> = {}) {
  const c = await pwRequest.newContext({ baseURL: url });
  const r = await c.post('/mcp', { data: { jsonrpc: '2.0', id: ++seq, method, ...(params ? { params } : {}) }, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers } });
  const body = r.headers()['content-type']?.includes('json') ? await r.json() : null;
  await c.dispose();
  return { status: r.status(), body };
}
const tool = async (key: string, name: string, args: Record<string, unknown> = {}) => {
  const r = await rpc(key, 'tools/call', { name, arguments: args });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.result as { isError?: boolean; content: { text: string }[]; structuredContent: any };
};
const data = async (key: string, name: string, args: Record<string, unknown> = {}) => {
  const r = await tool(key, name, args);
  expect(r.isError, r.content[0].text).toBeFalsy();
  return r.structuredContent;
};

test('keys: made and deleted by the person, shown once, stored as a hash, and they cannot touch the account', async () => {
  const { id, key } = await newKey(m, 'Claude Desktop');
  expect(key).toMatch(/^wed_[\w-]{43}$/);
  const { keys } = await (await m.get('/api/keys')).json();
  expect(keys).toEqual([expect.objectContaining({ id, name: 'Claude Desktop', prefix: key.slice(0, 12), last_used_at: null })]);
  expect(JSON.stringify(keys)).not.toContain(key.slice(12));
  expect((await (await a.get('/api/keys')).json()).keys).toEqual([]); // nobody else's
  expect((await a.delete(`/api/keys/${id}`)).status()).toBe(404);
  const db = new DatabaseSync(path.join(dir, 't.db'), { readOnly: true });
  const row = db.prepare('SELECT * FROM api_keys WHERE id = ?').get(id) as any;
  db.close();
  expect(JSON.stringify(row)).not.toContain(key.slice(12));
  expect(row.hash).toMatch(/^[a-f0-9]{64}$/);
  const k = await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${key}` } });
  expect((await (await k.get('/api/me')).json()).user.email).toBe('member@test.local');
  for (const [method, p, body] of [['get', '/api/keys'], ['post', '/api/keys', { name: 'x' }], ['delete', `/api/keys/${id}`], ['post', '/api/me/password', { current: 'member-pass-1', password: 'something-new-1' }], ['patch', '/api/me', { email: 'evil@example.com' }], ['post', '/api/logout']] as const)
    expect((await (k as any)[method](p, body ? { data: body } : undefined)).status(), `${method} ${p}`).toBe(403);
  // a wrong key is refused, also next to a valid login cookie
  expect((await m.get('/api/me', { headers: { authorization: 'Bearer wed_wrong' } })).status()).toBe(401);
  expect((await m.get('/api/me', { headers: { authorization: `Bearer ${key}x` } })).status()).toBe(401);
});

test('a key cannot reach the account by any spelling of the address', async () => {
  const { key } = await newKey(m, 'Sneaky');
  const k = await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${key}` } });
  const tries: [string, string, unknown?][] = [
    ['post', '/api/KEYS', { name: 'x' }], ['post', '/api/Keys/', { name: 'x' }], ['post', '/api//keys', { name: 'x' }], ['post', '/api/keys/', { name: 'x' }],
    ['get', '/api/KEYS/log'], ['get', '/api/keys/log/'], ['get', '/api/Keys'], ['delete', '/api/KEYS/1'],
    ['patch', '/api/ME', { name: 'Hacked' }], ['patch', '/api/me/', { name: 'Hacked' }], ['patch', '/api//me', { name: 'Hacked' }],
    ['post', '/api/me/password/', { current: 'member-pass-1', next: 'hacked-pass-123' }], ['post', '/api/ME/PASSWORD', { current: 'member-pass-1', next: 'hacked-pass-123' }],
    ['post', '/api/LOGOUT'], ['post', '/api/logout/'], ['post', '/api/Login', { email: 'member@test.local', password: 'member-pass-1' }],
  ];
  for (const [method, p, body] of tries) {
    const r = await (k as any)[method](p, body ? { data: body } : undefined);
    expect([403, 404], `${method} ${p}`).toContain(r.status());
  }
  // nothing changed: one key only, same name, the password still works
  expect((await (await m.get('/api/keys')).json()).keys.filter((x: any) => x.name === 'x')).toEqual([]);
  expect((await (await m.get('/api/me')).json()).user.name).toBe('Test Member');
  expect((await (await pwRequest.newContext({ baseURL: url })).post('/api/login', { data: { email: 'member@test.local', password: 'member-pass-1' } })).status()).toBe(200);
  // through MCP: ids must be whole numbers, so "../ME" never becomes an address
  for (const id of ['../ME', '1/../../me', 1.5, -3, '7'] as unknown[]) {
    const r = await tool(key, 'rename_item', { item_id: id, name: 'Hacked' });
    expect([r.isError, r.content[0].text], String(id)).toEqual([true, 'item_id must be a whole number above 0.']);
  }
  expect((await (await m.get('/api/me')).json()).user.name).toBe('Test Member');
});

test('an admin key has no admin powers, only the admin\'s boards, items and updates', async () => {
  const { key } = await newKey(a, 'Admin agent');
  const k = await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${key}` } });
  const memberId = (await (await a.get('/api/users')).json()).users.find((u: any) => u.email === 'member@test.local').id;
  const { workspaces } = await (await a.get('/api/workspaces')).json();
  const ws = workspaces.find((w: any) => w.key === 'team'), board = ws.boards[0];
  const spell = (p: string) => [p, p.toUpperCase().replace('/API/', '/api/'), p + '/', p.replace('/api/', '/api//')];
  const tries: [string, string, unknown?][] = [
    ...spell('/api/users').map(p => ['post', p, { name: 'Evil Admin', email: 'evil@example.com', role: 'admin' }] as [string, string, unknown]),
    ...spell(`/api/users/${memberId}`).flatMap(p => [['patch', p, { resetPassword: true }], ['patch', p, { role: 'admin' }], ['patch', p, { active: 0 }], ['delete', p]] as [string, string, unknown?][]),
    ...spell('/api/permissions').flatMap(p => [['get', p], ['put', p, { user_id: memberId, workspace_id: ws.id, level: 'edit' }]] as [string, string, unknown?][]),
    ...spell('/api/branding').map(p => ['patch', p, { name: 'Evil' }] as [string, string, unknown]),
    ...spell('/api/workspaces').map(p => ['post', p, { name: 'Evil space' }] as [string, string, unknown]),
    ...spell(`/api/workspaces/${ws.id}`).flatMap(p => [['patch', p, { name: 'Evil', privacy: 'open' }], ['delete', p]] as [string, string, unknown?][]),
    ...spell('/api/automations').map(p => ['get', p] as [string, string]),
    ['post', '/api/automations/run'], ['patch', `/api/boards/${board.id}`, { automations: [] }],
  ];
  for (const [method, p, body] of tries) {
    const r = await (k as any)[method](p, body ? { data: body } : undefined);
    expect([403, 404], `${method} ${p}`).toContain(r.status());
  }
  const users = (await (await a.get('/api/users')).json()).users;
  expect(users.find((u: any) => u.email === 'evil@example.com')).toBeUndefined();
  expect(users.find((u: any) => u.id === memberId)).toMatchObject({ role: 'member', active: 1 });
  expect((await (await pwRequest.newContext({ baseURL: url })).post('/api/login', { data: { email: 'member@test.local', password: 'member-pass-1' } })).status()).toBe(200);
  expect((await (await a.get('/api/workspaces')).json()).workspaces.find((w: any) => w.id === ws.id).name).toBe(ws.name);
  // the member's update cannot be deleted by the admin's key (an admin power), only by the admin in person
  const B = await full(a, await newBoard(a, 'team', 'Admin key board'));
  const { id: item } = await (await a.post(`/api/boards/${B.board.id}/items`, { data: { name: 'Shared', group_id: B.groups[0].id } })).json();
  const { id: upd } = await (await m.post(`/api/items/${item}/updates`, { data: { body: 'Member note' } })).json();
  expect((await k.delete(`/api/updates/${upd}`)).status()).toBe(403);
  // normal work stays: every board the admin sees, create, change, comment
  const hidden = await full(a, await newBoard(a, 'finance', 'Admin only board'));
  expect((await data(key, 'list_boards')).items.flatMap((w: any) => w.boards.map((b: any) => b.id))).toContain(hidden.board.id);
  const made = await data(key, 'create_item', { board_id: hidden.board.id, name: 'Quarter plan', values: { Status: 'Done' } });
  await data(key, 'add_update', { item_id: made.id, text: 'Ready' });
  expect((await data(key, 'get_item', { item_id: made.id })).values.Status).toBe('Done');
  expect((await a.delete(`/api/updates/${upd}`)).status()).toBe(200); // the admin in person still can
});

test('MCP details found by QA: null clears a cell, Origin null, the version header on initialize', async () => {
  const { key } = await newKey(a);
  const B = await full(a, await newBoard(a, 'team', 'Null board'));
  const { id } = await (await a.post(`/api/boards/${B.board.id}/items`, { data: { name: 'Clear me', group_id: B.groups[0].id } })).json();
  await data(key, 'set_status', { item_id: id, status: 'Done' });
  expect((await data(key, 'set_value', { item_id: id, column: 'Status', value: null })).value).toBeNull();
  expect((await data(key, 'get_item', { item_id: id })).values.Status).toBeUndefined();
  expect((await rpc(key, 'ping', undefined, { origin: 'null' })).status).toBe(403);
  expect((await rpc(key, 'ping', undefined, { origin: 'not a url' })).status).toBe(403);
  // a newer client sends its newest version in the header with initialize; the server offers its own
  const init = await rpc(key, 'initialize', { protocolVersion: '2099-01-01', capabilities: {}, clientInfo: { name: 't', version: '1' } }, { 'mcp-protocol-version': '2099-01-01' });
  expect([init.status, init.body.result.protocolVersion]).toEqual([200, '2025-11-25']);
  expect((await rpc(key, 'ping', undefined, { 'mcp-protocol-version': '2099-01-01' })).status).toBe(400);
  expect((await rpc(key, 'ping', undefined, { 'mcp-protocol-version': '2025-06-18' })).status).toBe(200);
});

test('MCP over HTTP: no key, no access; the protocol basics', async () => {
  expect((await rpc(null, 'initialize')).status).toBe(401);
  expect((await rpc('wed_nonsense', 'tools/list')).status).toBe(401);
  const { key } = await newKey(m);
  const init = await rpc(key, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  expect(init.body.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'wednesday' }, capabilities: { tools: {} } });
  expect((await rpc(key, 'initialize', { protocolVersion: '1999-01-01' })).body.result.protocolVersion).toBe('2025-11-25');
  const c = await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${key}` } });
  expect((await c.post('/mcp', { data: { jsonrpc: '2.0', method: 'notifications/initialized' } })).status()).toBe(202);
  expect((await c.get('/mcp')).status()).toBe(405);
  expect((await rpc(key, 'nonsense')).body.error.code).toBe(-32601);
  expect((await rpc(key, 'tools/list', undefined, { origin: 'https://evil.example.com' })).status).toBe(403);
  const names = (await rpc(key, 'tools/list')).body.result.tools.map((t: any) => t.name);
  expect(names).toEqual(['list_boards', 'get_board', 'my_tasks', 'search_items', 'get_item', 'create_item', 'set_status', 'set_value', 'rename_item', 'move_item', 'add_update']);
  expect((await rpc(key, 'tools/call', { name: 'no_such_tool', arguments: {} })).body.error.code).toBe(-32602);
});

test('a key sees only what its person sees, files included', async () => {
  const hidden = await full(a, await newBoard(a, 'finance', 'Secret plans'));
  const { id: row } = await (await a.post(`/api/boards/${hidden.board.id}/items`, { data: { name: 'Zebra secret', group_id: hidden.groups[0].id } })).json();
  const up = await (await a.post('/api/uploads', { data: Buffer.from('x'), headers: { 'x-filename': 'a.txt', 'content-type': 'application/octet-stream' } })).json();
  await a.post(`/api/items/${row}/updates`, { data: { body: `[[file:${up.id}|a.txt]]` } });
  const { key } = await newKey(m), admin = (await newKey(a)).key;
  const boards = (await data(key, 'list_boards')).items.flatMap((w: any) => w.boards.map((b: any) => b.id));
  expect(boards).not.toContain(hidden.board.id);
  expect((await data(admin, 'list_boards')).items.flatMap((w: any) => w.boards.map((b: any) => b.id))).toContain(hidden.board.id);
  for (const [name, args] of [['get_board', { board_id: hidden.board.id }], ['get_item', { item_id: row }], ['set_value', { item_id: row, column: 'Name', value: 'x' }], ['add_update', { item_id: row, text: 'hi' }], ['create_item', { board_id: hidden.board.id, name: 'x' }]] as const) {
    const r = await tool(key, name, args as any);
    expect(r.isError, name).toBe(true);
  }
  expect((await data(key, 'search_items', { query: 'zebra' })).items).toEqual([]);
  expect((await data(admin, 'search_items', { query: 'zebra' })).items.map((i: any) => i.id)).toEqual([row]);
  const k = await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${key}` } });
  expect((await k.get(up.url)).status()).toBe(404);
  expect((await (await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${admin}` } })).get(up.url)).status()).toBe(200);
});

test('every tool does what docs/MCP.md says', async () => {
  const { key } = await newKey(m);
  const B = await full(a, await newBoard(a, 'team', 'Agent board'));
  const col = async (type: string, title: string, settings = {}) => (await (await a.post(`/api/boards/${B.board.id}/columns`, { data: { type, title, settings } })).json()).id;
  // a new board has Person, Status and Date already
  await col('text', 'Notes'); await col('dropdown', 'Tags', { options: [{ id: 1, label: 'Web' }, { id: 2, label: 'Print' }] });
  const { id: g2 } = await (await a.post(`/api/boards/${B.board.id}/groups`, { data: { name: 'Later' } })).json();
  const today = new Date().toLocaleDateString('en-CA');

  const board = await data(key, 'get_board', { board_id: B.board.id });
  expect(board.columns.find((c: any) => c.title === 'Status').choices).toEqual(['In progress', 'Done', 'Stuck']);
  expect(board.groups.map((g: any) => g.name)).toContain('Later');
  const made = await data(key, 'create_item', { board_id: B.board.id, name: 'Write the brief', values: { Status: 'in progress', Person: 'Test Member', Date: today, Tags: 'Web, Print', Notes: 'Pebble blue' } });
  const item = await data(key, 'get_item', { item_id: made.id });
  expect(item).toMatchObject({ name: 'Write the brief', board_id: B.board.id, values: { Status: 'In progress', Person: ['Test Member'], Date: today, Tags: ['Web', 'Print'], Notes: 'Pebble blue' } });
  expect((await data(key, 'my_tasks')).items.map((t: any) => t.id)).toContain(made.id);
  expect((await data(key, 'set_status', { item_id: made.id, status: 'Done' })).value).toBe('Done');
  expect((await data(key, 'set_value', { item_id: made.id, column: 'Notes', value: 'Pebble green' })).value).toBe('Pebble green');
  const wrong = await tool(key, 'set_status', { item_id: made.id, status: 'Maybe' });
  expect([wrong.isError, wrong.content[0].text]).toEqual([true, '"Maybe" is not a choice in Status. The choices are: In progress, Done, Stuck.']);
  expect((await tool(key, 'set_value', { item_id: made.id, column: 'Colour', value: 'x' })).content[0].text).toContain('This board has no column "Colour"');
  await data(key, 'rename_item', { item_id: made.id, name: 'Write the short brief' });
  expect((await data(key, 'move_item', { item_id: made.id, group: 'Later' })).group).toBe('Later');
  const up = await data(key, 'add_update', { item_id: made.id, text: 'First draft is in the folder' });
  expect((await data(key, 'search_items', { query: 'pebble green' })).items.map((i: any) => i.id)).toEqual([made.id]);
  const after = await data(key, 'get_item', { item_id: made.id });
  expect(after).toMatchObject({ name: 'Write the short brief', group: 'Later', values: { Status: 'Done', Notes: 'Pebble green' } });
  expect(after.updates).toEqual([expect.objectContaining({ id: up.id, by: 'Test Member', text: 'First draft is in the folder' })]);
  expect((await full(a, B.board.id)).items.find((i: any) => i.id === made.id).group_id).toBe(g2);
  // another board: values move along by column name
  const B2 = await full(a, await newBoard(a, 'team', 'Agent board two'));
  expect((await data(key, 'move_item', { item_id: made.id, board_id: B2.board.id })).board_id).toBe(B2.board.id);
  // the log shows what the key did
  const { log } = await (await m.get('/api/keys/log')).json();
  expect(log.map((l: any) => `${l.method} ${l.path} ${l.status}`)).toEqual(expect.arrayContaining([`POST /api/items/${made.id}/updates 200`, `PATCH /api/items/${made.id} 200`, `POST /mcp 200`]));
  expect((await (await m.get('/api/keys')).json()).keys.find((k: any) => k.last_used_at)).toBeTruthy();
});

test('a deleted key stops at once, and the limit per minute holds', async () => {
  const { id, key } = await newKey(m);
  const c = await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${key}` } }); // one connection, kept alive
  expect((await c.post('/mcp', { data: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status()).toBe(200);
  await m.delete(`/api/keys/${id}`);
  expect((await c.post('/mcp', { data: { jsonrpc: '2.0', id: 2, method: 'ping' } })).status()).toBe(401);
  expect((await c.get('/api/workspaces')).status()).toBe(401);
  // a deactivated person's key stops too
  const { key: k2 } = await newKey(m), d = await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${k2}` } });
  const statuses: number[] = [];
  for (let i = 0; i < LIMIT + 3; i++) statuses.push((await d.get('/api/bugs/count')).status());
  expect(statuses.slice(0, LIMIT).every(s => s === 200)).toBe(true);
  const over = await d.get('/api/bugs/count');
  expect(over.status()).toBe(429);
  expect(Number(over.headers()['retry-after'])).toBeGreaterThan(0);
  expect((await m.get('/api/bugs/count')).status()).toBe(200); // the person's own login is not limited by the key
});

test('a key cannot make or stop public client links, and deleting a key stops the links it made before', async () => {
  const B = await newBoard(a, 'team', 'Client link board');
  const { id, key } = await newKey(a, 'Link agent');
  const k = await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${key}` } });
  for (const p of [`/api/boards/${B}/share`, `/api/BOARDS/${B}/SHARE`, `/api/boards/${B}/share/`, `${url}//api/boards/${B}/share`, `/api/boards//${B}/share`]) {
    expect([403, 404], `post ${p}`).toContain((await k.post(p)).status());
    expect([403, 404], `delete ${p}`).toContain((await k.delete(p)).status());
  }
  expect((await k.post(`/api/boards/${B}/share`)).status()).toBe(403);
  const shareOf = (b: number) => { const db = new DatabaseSync(path.join(dir, 't.db'), { readOnly: true }); const r = db.prepare("SELECT json_extract(meta, '$.share') AS s FROM boards WHERE id = ?").get(b) as any; db.close(); return r.s as string | null; };
  expect(shareOf(B)).toBeNull();
  // the person, logged in, still makes and stops links as before
  const { url: link } = await (await a.post(`/api/boards/${B}/share`)).json();
  expect((await a.get(link)).status()).toBe(200);
  expect((await k.delete(`/api/boards/${B}/share`)).status()).toBe(403);
  expect((await a.get(link)).status()).toBe(200);
  expect((await a.delete(`/api/boards/${B}/share`)).status()).toBe(200);
  expect((await a.get(link)).status()).toBe(404);
  // a link a key made before the ban (as the log shows it, any spelling), on a board next to one the person shared
  const old = await newBoard(a, 'team', 'Made by the key'), coded = await newBoard(a, 'team', 'Made by the key, address encoded'), mine = await newBoard(a, 'team', 'Made by the person');
  const { url: oldLink } = await (await a.post(`/api/boards/${old}/share`)).json();
  const { url: codedLink } = await (await a.post(`/api/boards/${coded}/share`)).json();
  const { url: myLink } = await (await a.post(`/api/boards/${mine}/share`)).json();
  const db = new DatabaseSync(path.join(dir, 't.db'));
  const uid = (db.prepare('SELECT user_id FROM api_keys WHERE id = ?').get(id) as any).user_id;
  db.prepare("INSERT INTO api_log (user_id, key_id, key_name, method, path, status) VALUES (?, ?, 'Link agent', 'POST', ?, 200)").run(uid, id, `/api/Boards/${old}/share/`);
  db.prepare("INSERT INTO api_log (user_id, key_id, key_name, method, path, status) VALUES (?, ?, 'Link agent', 'POST', ?, 200)").run(uid, id, '/api/boards/' + [...String(coded)].map(c => '%3' + c).join('') + '/share'); // QA: Express decodes %32%31 to 21
  db.prepare("INSERT INTO api_log (user_id, key_id, key_name, method, path, status) VALUES (?, ?, 'Link agent', 'POST', ?, 403)").run(uid, id, `/api/boards/${mine}/share`);
  db.close();
  expect((await a.get(oldLink)).status()).toBe(200);
  expect((await a.delete(`/api/keys/${id}`)).status()).toBe(200);
  expect((await a.get(oldLink)).status()).toBe(404);
  expect(shareOf(old)).toBeNull();
  expect((await a.get(codedLink)).status()).toBe(404);
  expect((await a.get(myLink)).status()).toBe(200); // a refused try by the key does not count
  // MCP has no tool for links
  const { key: k2 } = await newKey(a);
  expect((await rpc(k2, 'tools/list')).body.result.tools.map((t: any) => t.name).join(' ')).not.toMatch(/share|link/i);
});

test('MCP over stdio, with the program that Wednesday serves', async () => {
  const { key } = await newKey(m);
  const file = path.join(dir, 'wednesday-mcp.mjs');
  fs.writeFileSync(file, await (await (await pwRequest.newContext({ baseURL: url })).get('/wednesday-mcp.mjs')).body());
  const c = spawn(process.execPath, [file], { cwd: os.tmpdir(), env: { PATH: process.env.PATH, WEDNESDAY_URL: url, WEDNESDAY_API_KEY: key } });
  let out = '';
  c.stdout.on('data', d => { out += d; });
  const lines = () => out.split('\n').filter(Boolean).map(l => JSON.parse(l));
  c.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }) + '\n');
  c.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  c.stdin.write('not json\n');
  c.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_boards', arguments: {} } }) + '\n');
  c.stdin.end();
  expect(await new Promise(r => c.on('close', r))).toBe(0);
  const got = lines();
  expect(got.find(l => l.id === 1).result.serverInfo.name).toBe('wednesday');
  expect(got.find(l => l.id === null).error.code).toBe(-32700);
  expect(got.find(l => l.id === 2).result.structuredContent.items.length).toBeGreaterThan(0);
  // without its settings it says what is missing
  const bare = spawn(process.execPath, [file], { env: { PATH: process.env.PATH } });
  let err = ''; bare.stderr.on('data', d => { err += d; });
  expect(await new Promise(r => bare.on('close', r))).toBe(1);
  expect(err).toContain('WEDNESDAY_API_KEY');
  // the key goes only over https, or plain http to this computer
  const run = (u: string) => new Promise<[number, string]>(done => {
    const x = spawn(process.execPath, [file], { env: { PATH: process.env.PATH, WEDNESDAY_URL: u, WEDNESDAY_API_KEY: key } });
    let e = ''; x.stderr.on('data', d => { e += d; });
    x.stdin.end(); x.on('close', code => done([code ?? -1, e]));
  });
  for (const u of ['http://wednesday.example.com', 'HTTP://192.168.1.20:4000', 'http://127.0.0.1.example.com', 'http://localhost@example.com', 'ftp://example.com', 'not an address']) {
    const [code, e] = await run(u);
    expect(code, u).toBe(1);
    expect(e, u).toContain('https://');
  }
  for (const u of [url, url.replace('127.0.0.1', 'localhost'), 'https://wednesday.example.com']) expect((await run(u))[0], u).toBe(0);
});

test('a new password, a reset or a deactivated account stops all the person\'s keys', async () => {
  const works = async (key: string) => (await (await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${key}` } })).get('/api/workspaces')).status();
  const made = await (await a.post('/api/users', { data: { name: 'Key Person', email: 'keyperson@test.local' } })).json();
  const kp = await pwRequest.newContext({ baseURL: url });
  await kp.post('/api/login', { data: { email: 'keyperson@test.local', password: made.temporaryPassword } });
  expect((await kp.post('/api/me/password', { data: { current: made.temporaryPassword, password: 'key-person-pass-1', next: 'key-person-pass-1' } })).status()).toBe(200);
  // 1) the person sets a new password
  const one = [await newKey(kp, 'A'), await newKey(kp, 'B')];
  for (const k of one) expect(await works(k.key)).toBe(200);
  const { key: other } = await newKey(m, 'Someone else');
  expect((await kp.post('/api/me/password', { data: { current: 'key-person-pass-1', next: 'key-person-pass-2' } })).status()).toBe(200);
  for (const k of one) expect(await works(k.key)).toBe(401);
  expect((await (await kp.get('/api/keys')).json()).keys).toEqual([]);
  expect(await works(other)).toBe(200); // nobody else's
  // 2) an admin resets the password
  const two = await newKey(kp, 'C');
  expect(await works(two.key)).toBe(200);
  expect((await a.patch(`/api/users/${made.id}`, { data: { resetPassword: true } })).status()).toBe(200);
  expect(await works(two.key)).toBe(401);
  // 3) deactivated: the keys are gone, and do not come back when the account is active again
  const k3 = await pwRequest.newContext({ baseURL: url });
  const { temporaryPassword } = await (await a.patch(`/api/users/${made.id}`, { data: { resetPassword: true } })).json();
  await k3.post('/api/login', { data: { email: 'keyperson@test.local', password: temporaryPassword } });
  await k3.post('/api/me/password', { data: { current: temporaryPassword, next: 'key-person-pass-3' } });
  const three = await newKey(k3, 'D');
  expect(await works(three.key)).toBe(200);
  expect((await a.patch(`/api/users/${made.id}`, { data: { active: false } })).status()).toBe(200);
  expect((await a.patch(`/api/users/${made.id}`, { data: { active: true } })).status()).toBe(200);
  expect(await works(three.key)).toBe(401);
  const db = new DatabaseSync(path.join(dir, 't.db'), { readOnly: true });
  expect((db.prepare("SELECT COUNT(*) AS n FROM api_keys k JOIN users u ON u.id = k.user_id WHERE u.email = 'keyperson@test.local'").get() as any).n).toBe(0);
  db.close();
});

test('Profile > API keys: make one, see it once, delete it', async ({ page }) => {
  await loginOk(page, 'member@test.local', 'member-pass-1');
  await page.getByTestId('who').click();
  const card = page.getByTestId('api-keys');
  await card.getByPlaceholder('Name, for example Claude Desktop').fill('Laptop agent');
  await card.getByRole('button', { name: 'Create key', exact: true }).click();
  const key = await card.locator('#keyval').inputValue();
  expect(key).toMatch(/^wed_/);
  await expect(card.locator('tr', { hasText: 'Laptop agent' })).toContainText(key.slice(0, 12));
  await page.reload();
  await page.getByTestId('who').click();
  await expect(page.getByTestId('api-keys').locator('#keyval')).toHaveCount(0);
  await page.getByTestId('api-keys').locator('tr', { hasText: 'Laptop agent' }).getByRole('button', { name: 'Delete' }).click();
  await page.locator('#pop [data-a=pcok]').click();
  await expect(page.getByTestId('api-keys').locator('tr', { hasText: 'Laptop agent' })).toHaveCount(0);
  const r = await page.request.get('/api/me', { headers: { authorization: `Bearer ${key}` } });
  expect(r.status()).toBe(401);
});

test('Profile > API keys: "Create key and copy setup command" copies the command with the key, and shows the key once', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  await loginOk(page, 'member@test.local', 'member-pass-1');
  await page.getByTestId('who').click();
  const card = page.getByTestId('api-keys');
  await expect(card.getByTestId('key-copied')).toHaveCount(0);
  await card.getByPlaceholder('Name, for example Claude Desktop').fill('Terminal agent');
  await card.getByRole('button', { name: 'Create key and copy setup command' }).click();
  const note = card.getByTestId('key-copied');
  await expect(note).toContainText('Copied. Paste it in your terminal (or your AI agent settings) to connect. After you leave this page, the key will not be shown again.');
  await expect(note).toContainText("Don't paste the key into a chat: chats keep history.");
  const key = await card.locator('#keyval').inputValue();
  expect(key).toMatch(/^wed_[\w-]{43}$/);
  await expect(card.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`claude mcp add --transport http wednesday ${new URL(baseURL!).origin}/mcp --header "Authorization: Bearer ${key}"`);
  expect(await page.locator('body').innerText()).not.toContain(key); // the key is only in its field, the command only in the clipboard
  expect((await page.request.post('/mcp', { headers: { authorization: `Bearer ${key}` }, data: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status()).toBe(200);
  // once: gone after leaving the page
  await page.reload();
  await page.getByTestId('who').click();
  await expect(page.getByTestId('api-keys').locator('#keyval')).toHaveCount(0);
  await expect(page.getByTestId('key-copied')).toHaveCount(0);
  // the plain button still only makes the key, nothing copied
  await page.evaluate(() => navigator.clipboard.writeText('unchanged'));
  await page.getByTestId('api-keys').getByPlaceholder('Name, for example Claude Desktop').fill('Plain');
  await page.getByTestId('api-keys').getByRole('button', { name: 'Create key', exact: true }).click();
  await expect(page.getByTestId('api-keys').locator('#keyval')).toHaveValue(/^wed_/);
  await expect(page.getByTestId('key-copied')).toHaveCount(0);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('unchanged');
  // when the clipboard refuses, it says so and the key is still there to copy
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); });
  await page.getByTestId('api-keys').getByPlaceholder('Name, for example Claude Desktop').fill('No clipboard');
  await page.getByTestId('api-keys').getByRole('button', { name: 'Create key and copy setup command' }).click();
  await expect(page.getByTestId('key-copied')).toContainText('could not be copied');
  await expect(page.getByTestId('api-keys').locator('pre')).toBeVisible(); // the command it points to is open
  await expect(page.getByTestId('api-keys').locator('#keyval')).toHaveValue(/^wed_/);
});

test('Connect Claude Desktop: a .mcpb extension for this Wednesday, with the address built in and no key inside', async () => {
  const get = (c: APIRequestContext, u?: string) => c.get(`/api/keys/claude-desktop.mcpb${u ? `?url=${encodeURIComponent(u)}` : ''}`);
  const r = await get(m);
  expect(r.status()).toBe(200);
  expect(r.headers()['content-disposition']).toContain('Wednesday.mcpb');
  const file = path.join(dir, 'Wednesday.mcpb'), out = path.join(dir, 'ext');
  fs.writeFileSync(file, await r.body());
  const { execFileSync } = await import('node:child_process');
  execFileSync('unzip', ['-q', '-o', file, '-d', out]); // a normal zip
  const man = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
  expect(man).toMatchObject({ manifest_version: '0.3', name: 'wednesday', display_name: 'Wednesday', author: { name: 'Wednesday contributors' },
    server: { type: 'node', entry_point: 'server/index.mjs', mcp_config: { command: 'node', args: ['${__dirname}/server/index.mjs'], env: { WEDNESDAY_URL: url, WEDNESDAY_API_KEY: '${user_config.api_key}' } } },
    user_config: { api_key: { type: 'string', sensitive: true, required: true } } });
  expect(man.version).toMatch(/^\d+\.\d+\.\d+$/);
  expect(man.tools.map((t: any) => t.name)).toContain('my_tasks');
  expect(fs.existsSync(path.join(out, man.server.entry_point))).toBe(true);
  expect(fs.readFileSync(file).toString('latin1')).not.toMatch(/wed_[\w-]{43}/); // no key in the file
  // run it the way Claude Desktop does: ${__dirname} and the key the person pasted
  const { key } = await newKey(m, 'Claude Desktop');
  const sub = (v: string) => v.replace('${__dirname}', out).replace('${user_config.api_key}', key);
  const c = spawn(process.execPath, man.server.mcp_config.args.map(sub), { cwd: os.tmpdir(), env: { PATH: process.env.PATH, ...Object.fromEntries(Object.entries(man.server.mcp_config.env).map(([k, v]) => [k, sub(String(v))])) } });
  let got = ''; c.stdout.on('data', d => { got += d; });
  c.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Claude Desktop', version: '1' } } }) + '\n');
  c.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'my_tasks', arguments: {} } }) + '\n');
  c.stdin.end();
  expect(await new Promise(r => c.on('close', r))).toBe(0);
  const lines = got.split('\n').filter(Boolean).map(l => JSON.parse(l));
  expect(lines.find(l => l.id === 2).result.isError).toBeFalsy();
  // only for this computer or https; only a logged-in person
  // QA: a link from someone else cannot choose the address: url= is ignored, the server puts in its own
  for (const evil of ['https://evil.example', 'http://wednesday.example.com']) {
    const f = (await (await get(m, evil)).body()).toString('latin1');
    expect(f, evil).toContain(`"WEDNESDAY_URL": "${url}"`);
    expect(f, evil).not.toContain(`"WEDNESDAY_URL": "${evil}"`);
  }
  // the address this request came to: a Host header that is not this computer, over plain http, is refused
  expect((await m.get('/api/keys/claude-desktop.mcpb', { headers: { host: 'wednesday.example.com' } })).status()).toBe(400);
  const k = await pwRequest.newContext({ baseURL: url, extraHTTPHeaders: { authorization: `Bearer ${key}` } });
  expect((await get(k)).status()).toBe(403);
  expect((await get(await pwRequest.newContext({ baseURL: url }))).status()).toBe(401);
});

test('Profile > API keys: "Connect Claude Desktop" makes a key, copies it, and downloads Wednesday.mcpb', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  await loginOk(page, 'member@test.local', 'member-pass-1');
  await page.getByTestId('who').click();
  const card = page.getByTestId('api-keys');
  await expect(card.locator('.keydesk')).toContainText('Then open Claude Desktop and say: show my tasks in Wednesday');
  const [dl] = await Promise.all([page.waitForEvent('download'), card.getByTestId('connect-desktop').click()]);
  expect(dl.suggestedFilename()).toBe('Wednesday.mcpb');
  const steps = card.getByTestId('key-desktop');
  await expect(steps).toContainText('Open Wednesday.mcpb');
  await expect(steps).toContainText('paste it (Ctrl+V, or ⌘V on a Mac): it is already copied');
  await expect(steps).toContainText('show my tasks in Wednesday');
  const key = await card.locator('#keyval').inputValue();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key);
  const day = await page.evaluate(() => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' }));
  await expect(card.locator('tr', { hasText: key.slice(0, 12) })).toContainText(`Claude Desktop (${day})`);
  const saved = path.join(dir, 'ui.mcpb'); await dl.saveAs(saved);
  expect(fs.readFileSync(saved).toString('latin1')).not.toContain(key);
  expect(fs.readFileSync(saved).toString('latin1')).toContain(`"WEDNESDAY_URL": "${new URL(baseURL!).origin}"`);
});

test('Connect Claude Desktop asks first whether to delete the old Claude Desktop keys, and deletes them only when ticked', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  await loginOk(page, 'admin@test.local', 'admin-pass-1');
  const make = (name: string) => page.evaluate(async n => (await fetch('/api/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: n }) })).json(), name);
  const names = async () => ((await page.evaluate(async () => (await fetch('/api/keys')).json())) as { keys: { name: string }[] }).keys.map(k => k.name).sort();
  // a clean start for this person
  await page.evaluate(async () => { for (const k of (await (await fetch('/api/keys')).json()).keys) await fetch(`/api/keys/${k.id}`, { method: 'DELETE' }); });
  expect(await names()).toEqual([]);
  const oldKey = ((await make('Claude Desktop (1 Jan)')) as { key: string }).key;
  await make('Claude Desktop'); await make('Script'); await make('My Claude Desktop notes');
  await page.getByTestId('who').click();
  const card = page.getByTestId('api-keys');
  let downloads = 0; page.on('download', () => { downloads++; });

  // the question comes first: nothing is made or downloaded yet, and the box is ticked
  await card.getByTestId('connect-desktop').click();
  const ask = card.getByTestId('desktop-ask');
  await expect(ask).toContainText('Delete your old Claude Desktop keys?');
  await expect(ask).toContainText('Claude Desktop (1 Jan)');
  await expect(ask).toContainText(/Delete Claude Desktop(, | \(1 Jan\), )/);
  await expect(ask).not.toContainText('Script');
  await expect(ask.locator('#keyaskdel')).toBeChecked();
  expect(await names()).toHaveLength(4);
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toHaveCount(0);
  expect(await names()).toHaveLength(4);

  // not ticked: a new key, and the old ones stay
  await card.getByTestId('connect-desktop').click();
  await ask.locator('#keyaskdel').uncheck();
  const [dl1] = await Promise.all([page.waitForEvent('download'), ask.getByTestId('desktop-go').click()]);
  expect(dl1.suggestedFilename()).toBe('Wednesday.mcpb');
  await expect(card.getByTestId('key-desktop')).toBeVisible();
  let now = await names();
  expect(now).toHaveLength(5);
  expect(now).toEqual(expect.arrayContaining(['Claude Desktop', 'Claude Desktop (1 Jan)', 'Script', 'My Claude Desktop notes']));

  // ticked (as it comes): only the newest Claude Desktop key remains, and its key is the one on the page and in the clipboard
  await card.getByTestId('connect-desktop').click();
  await expect(ask).toContainText('Claude Desktop (1 Jan)');
  await expect(ask.locator('#keyaskdel')).toBeChecked();
  await Promise.all([page.waitForEvent('download'), ask.getByTestId('desktop-go').click()]);
  await expect(card.getByTestId('key-desktop')).toBeVisible();
  const key = await card.locator('#keyval').inputValue();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key);
  now = await names();
  expect(now).toHaveLength(3);
  expect(now).toEqual(expect.arrayContaining(['Script', 'My Claude Desktop notes']));
  expect(now.filter(n => n.startsWith('Claude Desktop ('))).toHaveLength(1);
  await expect(card.locator('tr', { hasText: key.slice(0, 12) })).toContainText('Claude Desktop (');
  await expect(card.locator('tbody tr')).toHaveCount(3);
  // the new key works, the deleted ones do not
  const mcp = (k: string) => page.request.post('/mcp', { data: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers: { authorization: `Bearer ${k}` } }).then(r => r.status());
  expect(await mcp(key)).toBe(200);
  expect(await mcp(oldKey)).toBe(401);
  expect(downloads).toBe(2);
});
