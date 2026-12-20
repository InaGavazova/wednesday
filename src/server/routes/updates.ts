import { Router } from 'express';
import type { DB } from '../db.js';
import { requireUser } from '../auth.js';
import { atLeast, boardLevel } from '../perms.js';
import { mayAttach } from '../attached.js';
import { logActivity } from './board-engine.js';

export function notify(db: DB, o: { to: number; from: number; kind: string; boardId: number | null; itemId: number | null; text: string }) {
  if (o.to === o.from) return;
  db.prepare('INSERT INTO notifications (user_id, from_user_id, kind, board_id, item_id, text) VALUES (?, ?, ?, ?, ?, ?)')
    .run(o.to, o.from, o.kind, o.boardId, o.itemId, o.text);
}

/** People tagged as @First or @"Full Name" in an update body, plus explicit ids from the picker. */
export function mentionedUsers(db: DB, body: string, ids: unknown): number[] {
  const users = db.prepare('SELECT id, name FROM users WHERE active = 1').all() as { id: number; name: string }[];
  const out = new Set<number>(Array.isArray(ids) ? ids.map(Number).filter(i => users.some(u => u.id === i)) : []);
  const lower = body.toLowerCase();
  for (const u of users) {
    const full = '@' + u.name.toLowerCase();
    const first = '@' + u.name.split(/\s+/)[0].toLowerCase();
    const re = new RegExp(`${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u');
    if (lower.includes(full) || re.test(lower)) out.add(u.id);
  }
  return [...out];
}

export function updateRoutes(db: DB) {
  const r = Router();
  r.use(requireUser());

  const itemBoard = (itemId: number) => db.prepare('SELECT board_id, name FROM items WHERE id = ?').get(itemId) as { board_id: number; name: string } | undefined;

  r.get('/items/:id/updates', (req, res) => {
    const id = Number(req.params.id);
    const it = itemBoard(id);
    if (!it) return res.status(404).json({ error: 'not found' });
    if (boardLevel(db, req.user!, it.board_id) === 'none') return res.status(403).json({ error: 'no access' });
    const rows = db.prepare(`SELECT u.id, u.parent_id, u.body, u.created_at, u.user_id, us.name AS user_name,
        (SELECT COUNT(*) FROM update_likes l WHERE l.update_id = u.id) AS likes,
        EXISTS (SELECT 1 FROM update_likes l WHERE l.update_id = u.id AND l.user_id = ?) AS liked,
        (SELECT group_concat(lu.name, ', ') FROM update_likes l JOIN users lu ON lu.id = l.user_id WHERE l.update_id = u.id) AS liked_by
      FROM updates u JOIN users us ON us.id = u.user_id WHERE u.item_id = ? ORDER BY u.id`).all(req.user!.id, id);
    res.json({ updates: rows });
  });

  // Like / unlike an update.
  r.post('/updates/:id/like', (req, res) => {
    const up = db.prepare('SELECT item_id FROM updates WHERE id = ?').get(Number(req.params.id)) as { item_id: number } | undefined;
    if (!up) return res.status(404).json({ error: 'not found' });
    const it = itemBoard(up.item_id);
    if (!it || boardLevel(db, req.user!, it.board_id) === 'none') return res.status(403).json({ error: 'no access' });
    const had = db.prepare('SELECT 1 FROM update_likes WHERE update_id = ? AND user_id = ?').get(Number(req.params.id), req.user!.id);
    if (had) db.prepare('DELETE FROM update_likes WHERE update_id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
    else db.prepare('INSERT INTO update_likes (update_id, user_id) VALUES (?, ?)').run(Number(req.params.id), req.user!.id);
    res.json({ liked: !had });
  });

  // Files tab: file and link columns of the item plus links written in its updates.
  r.get('/items/:id/files', (req, res) => {
    const id = Number(req.params.id);
    const it = itemBoard(id);
    if (!it) return res.status(404).json({ error: 'not found' });
    if (boardLevel(db, req.user!, it.board_id) === 'none') return res.status(403).json({ error: 'no access' });
    const files: { name: string; url: string; source: string }[] = [];
    for (const v of db.prepare("SELECT c.title, iv.value FROM item_values iv JOIN columns c ON c.id = iv.column_id WHERE iv.item_id = ? AND c.type IN ('file', 'link')").all(id) as { title: string; value: string }[]) {
      const x = JSON.parse(v.value);
      for (const f of Array.isArray(x) ? x : [x]) if (f?.url) files.push({ name: f.name || f.text || f.url, url: f.url, source: v.title });
    }
    for (const u of db.prepare('SELECT body FROM updates WHERE item_id = ?').all(id) as { body: string }[]) {
      for (const m of u.body.matchAll(/\[\[file:([a-f0-9]{32}(?:\.[a-z0-9]{1,8})?)\|([^\]]*)\]\]/g)) files.push({ name: m[2], url: `/api/files/${m[1]}?n=${encodeURIComponent(m[2])}`, source: 'Update' });
      for (const m of u.body.matchAll(/https?:\/\/[^\s<>"]+/g)) files.push({ name: m[0].split('/').filter(Boolean).pop() || m[0], url: m[0], source: 'Update' });
    }
    res.json({ files });
  });

  // Anyone who can see the board may comment.
  r.post('/items/:id/updates', (req, res) => {
    const id = Number(req.params.id);
    const it = itemBoard(id);
    if (!it) return res.status(404).json({ error: 'not found' });
    if (!atLeast(boardLevel(db, req.user!, it.board_id), 'view')) return res.status(403).json({ error: 'no access' });
    const body = String(req.body?.body ?? '').trim();
    if (!body) return res.status(400).json({ error: 'Write something or attach a file first' });
    if (!mayAttach(db, req.user!, body)) return res.status(404).json({ error: 'not found' });
    const parent = req.body?.parent_id ? Number(req.body.parent_id) : null;
    if (parent && !db.prepare('SELECT 1 FROM updates WHERE id = ? AND item_id = ?').get(parent, id)) return res.status(400).json({ error: 'bad parent' });
    const out = db.prepare('INSERT INTO updates (item_id, parent_id, user_id, body) VALUES (?, ?, ?, ?)').run(id, parent, req.user!.id, body);
    logActivity(db, it.board_id, id, req.user!.id, parent ? 'reply_posted' : 'update_posted', {});
    const mentioned = mentionedUsers(db, body, req.body?.mentions);
    for (const to of mentioned) {
      // only notify people who can open the board
      const u = db.prepare('SELECT id, name, email, role, must_change_password, active FROM users WHERE id = ?').get(to) as any;
      if (u && boardLevel(db, u, it.board_id) !== 'none') notify(db, { to, from: req.user!.id, kind: 'mention', boardId: it.board_id, itemId: id, text: `${req.user!.name} mentioned you on "${it.name}"` });
    }
    // reply: tell the author of the thread
    if (parent) {
      const p = db.prepare('SELECT user_id FROM updates WHERE id = ?').get(parent) as { user_id: number };
      if (!mentioned.includes(p.user_id)) notify(db, { to: p.user_id, from: req.user!.id, kind: 'reply', boardId: it.board_id, itemId: id, text: `${req.user!.name} replied on "${it.name}"` });
    }
    res.json({ id: Number(out.lastInsertRowid), mentioned });
  });

  r.delete('/updates/:id', (req, res) => {
    const u = db.prepare('SELECT user_id FROM updates WHERE id = ?').get(Number(req.params.id)) as { user_id: number } | undefined;
    if (!u) return res.status(404).json({ error: 'not found' });
    if (u.user_id !== req.user!.id && req.user!.role !== 'admin') return res.status(403).json({ error: 'only the author can delete' });
    db.prepare('DELETE FROM updates WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  r.get('/notifications', (req, res) => {
    const rows = db.prepare(`SELECT n.id, n.kind, n.board_id, n.item_id, n.text, n.read, n.created_at, n.from_user_id, b.key AS board_key FROM notifications n
      LEFT JOIN boards b ON b.id = n.board_id WHERE n.user_id = ? ORDER BY n.id DESC LIMIT 50`).all(req.user!.id);
    res.json({ notifications: rows, unread: (rows as any[]).filter(r => !r.read).length });
  });
  r.post('/notifications/:id/read', (req, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
    res.json({ ok: true });
  });
  r.post('/notifications/read-all', (req, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  return r;
}
