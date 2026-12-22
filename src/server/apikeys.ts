// Personal API keys, for AI agents (MCP) and scripts. A key acts as the person who made it, with exactly their rights.
// Only a hash is stored; the key itself is shown once. Every request made with a key is logged, and there is a limit per minute.
import crypto from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import type { DB } from './db.js';
import { USER_COLS, humanOnly, requireUser, type User } from './auth.js';
import { extensionFile, extensionUrl } from './mcpb.js';
import fs from 'node:fs';
import path from 'node:path';

declare global { namespace Express { interface Request { apiKey?: { id: number; name: string } } } }

export const KEY_PREFIX = 'wed_';
const MAX_KEYS = 20, LOG_DAYS = 90;
const perMinute = () => Number(process.env.API_RATE_LIMIT) || 300;
const hash = (key: string) => crypto.createHash('sha256').update(key).digest('hex');

const hits = new Map<number, number[]>();
/** Seconds to wait, or 0. */
function overLimit(keyId: number, now = Date.now()) {
  const l = (hits.get(keyId) ?? []).filter(t => t > now - 60e3);
  if (l.length >= perMinute()) { hits.set(keyId, l); return Math.ceil((l[0] + 60e3 - now) / 1000); }
  l.push(now); hits.set(keyId, l);
  return 0;
}

export function apiKeyMiddleware(db: DB) {
  const log = db.prepare('INSERT INTO api_log (user_id, key_id, key_name, method, path, status) VALUES (?, ?, ?, ?, ?, ?)');
  let n = 0;
  return (req: Request, res: Response, next: NextFunction) => {
    const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '');
    if (!m) return next();
    // a key replaces any login cookie: what happens is always what the key may do
    req.user = undefined;
    const row = m[1].startsWith(KEY_PREFIX) && db.prepare(`SELECT k.id AS key_id, k.name AS key_name, ${USER_COLS.split(', ').map(c => 'u.' + c).join(', ')}
      FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.hash = ? AND u.active = 1`).get(hash(m[1])) as (User & { key_id: number; key_name: string }) | undefined;
    if (!row) return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'This API key does not work. It may have been deleted.' });
    const wait = overLimit(row.key_id);
    if (wait) return res.status(429).set('Retry-After', String(wait)).json({ error: `Too many requests with this API key. Try again in ${wait} seconds.` });
    const { key_id, key_name, ...user } = row;
    req.user = user; req.apiKey = { id: key_id, name: key_name };
    db.prepare("UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?").run(key_id);
    res.on('finish', () => {
      log.run(user.id, key_id, key_name, req.method, req.originalUrl.split('?')[0].slice(0, 300), res.statusCode);
      if (++n % 200 === 0) db.prepare(`DELETE FROM api_log WHERE at < datetime('now', '-${LOG_DAYS} days')`).run();
    });
    next();
  };
}

/** Before keys were barred from them, a key could make a public client link. Deleting the key stops every link it made,
 *  found in the log (the log keeps 90 days). A link a person made again later on the same board is stopped too: safe, they can make it again. */
export function stopKeyLinks(db: DB, keyId: number) {
  const rows = db.prepare("SELECT path FROM api_log WHERE key_id = ? AND method = 'POST' AND status BETWEEN 200 AND 299").all(keyId) as { path: string }[];
  const stop = db.prepare("UPDATE boards SET meta = json_remove(meta, '$.share') WHERE id = ?");
  const ids = new Set<number>();
  for (const { path: raw } of rows) {
    let path = raw;
    try { path = decodeURIComponent(raw); } catch { /* left as it was logged */ }
    const m = /^\/+api\/+boards\/+(\d+)\/+share\/*$/i.exec(path);
    if (m) ids.add(Number(m[1]));
  }
  for (const b of ids) stop.run(b);
  return ids.size;
}

/** A new password, a reset or a deactivated account: every key of the person stops, with the links those keys made. */
export function revokeKeys(db: DB, userId: number) {
  for (const { id } of db.prepare('SELECT id FROM api_keys WHERE user_id = ?').all(userId) as { id: number }[]) {
    stopKeyLinks(db, id);
    hits.delete(id);
  }
  return db.prepare('DELETE FROM api_keys WHERE user_id = ?').run(userId).changes;
}

/** Profile > API keys: only the person, logged in. A key cannot reach these (humanOnly, on the routes themselves). */
export function apiKeyRoutes(db: DB) {
  const r = Router();
  r.use('/keys', humanOnly, requireUser());
  r.get('/keys', (req, res) => {
    res.json({ keys: db.prepare('SELECT id, name, prefix, created_at, last_used_at FROM api_keys WHERE user_id = ? ORDER BY id DESC').all(req.user!.id) });
  });
  r.post('/keys', (req, res) => {
    const name = String(req.body?.name ?? '').trim().slice(0, 80);
    if (!name) return res.status(400).json({ error: 'Give the key a name, for example the program that will use it' });
    if ((db.prepare('SELECT COUNT(*) AS n FROM api_keys WHERE user_id = ?').get(req.user!.id) as { n: number }).n >= MAX_KEYS) return res.status(400).json({ error: 'You have 20 keys already. Delete one first.' });
    const key = KEY_PREFIX + crypto.randomBytes(32).toString('base64url');
    const id = Number(db.prepare('INSERT INTO api_keys (user_id, name, hash, prefix) VALUES (?, ?, ?, ?)').run(req.user!.id, name, hash(key), key.slice(0, 12)).lastInsertRowid);
    res.json({ id, key });
  });
  r.delete('/keys/:id', (req, res) => {
    const id = Number(req.params.id);
    const own = db.prepare('SELECT id FROM api_keys WHERE id = ? AND user_id = ?').get(id, req.user!.id);
    if (!own) return res.status(404).json({ error: 'not found' });
    db.exec('BEGIN');
    try {
      stopKeyLinks(db, id);
      db.prepare('DELETE FROM api_keys WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    hits.delete(Number(req.params.id));
    res.json({ ok: true });
  });
  // Profile > API keys > Connect Claude Desktop: the extension for this Wednesday. No key inside (Claude Desktop asks for it).
  r.get('/keys/claude-desktop.mcpb', (req, res) => {
    // the address comes from the server itself, never from the link: a link from someone else must not point the extension
    // (and the key pasted into it) at another server. PUBLIC_URL when set, else the address this request came to.
    const url = extensionUrl(process.env.PUBLIC_URL || `${req.protocol}://${req.get('host') ?? ''}`);
    if (!url) return res.status(400).json({ error: 'Claude Desktop needs the https:// address of your Wednesday. Plain http:// works only on this computer (127.0.0.1 or localhost). Behind a proxy, set PUBLIC_URL.' });
    let version = '1.0.0';
    try { version = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')).version || version; } catch { /* the default */ }
    const file = extensionFile(url, version);
    if (!file) return res.status(503).json({ error: 'The Claude Desktop extension is not built yet. Run npm run build.' });
    res.set('Content-Disposition', 'attachment; filename="Wednesday.mcpb"').type('application/zip').send(file);
  });
  r.get('/keys/log', (req, res) => {
    res.json({ log: db.prepare('SELECT key_name, method, path, status, at FROM api_log WHERE user_id = ? ORDER BY id DESC LIMIT 50').all(req.user!.id) });
  });
  return r;
}
