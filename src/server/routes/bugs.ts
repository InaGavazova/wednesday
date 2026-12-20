// Bug reports: the bug button next to the bell. Everyone can add, reply and change the status; the author or an admin deletes.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { DB } from '../db.js';
import { requireUser } from '../auth.js';
import { mayAttach } from '../attached.js';
import { UPLOADS } from './files.js';
import { notify } from './updates.js';

const STATUS = ['open', 'progress', 'fixed'];
const IMAGE = /^[a-f0-9]{32}\.(png|jpe?g|gif|webp)$/;
const MAX_TEXT = 5000, MAX_FILES = 5;

/** The pictures of a report, as stored by POST /api/uploads; null when something else was sent. */
function pictures(v: unknown): { id: string; name: string }[] | null {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > MAX_FILES) return null;
  const out = v.map(f => ({ id: String(f?.id ?? ''), name: String(f?.name ?? '').slice(0, 160) || 'picture' }));
  return out.every(f => IMAGE.test(f.id) && fs.existsSync(path.join(UPLOADS(), f.id))) ? out : null;
}

export function bugRoutes(db: DB) {
  const r = Router();
  r.use('/bugs', requireUser());
  const get = (id: unknown) => db.prepare('SELECT id, user_id FROM bugs WHERE id = ?').get(Number(id) || 0) as { id: number; user_id: number | null } | undefined;
  const touch = (id: number) => db.prepare("UPDATE bugs SET updated_at = datetime('now') WHERE id = ?").run(id);

  r.get('/bugs', (_req, res) => {
    const bugs = db.prepare('SELECT b.id, b.user_id, u.name AS user_name, b.text, b.files, b.status, b.created_at, b.updated_at FROM bugs b LEFT JOIN users u ON u.id = b.user_id ORDER BY b.id DESC').all() as any[];
    const replies = db.prepare('SELECT r.id, r.bug_id, r.user_id, u.name AS user_name, r.text, r.created_at FROM bug_replies r LEFT JOIN users u ON u.id = r.user_id ORDER BY r.id').all() as any[];
    const by = new Map<number, any[]>();
    for (const { bug_id, ...x } of replies) by.set(bug_id, [...(by.get(bug_id) ?? []), x]);
    res.json({ bugs: bugs.map(b => ({ ...b, files: JSON.parse(b.files), replies: by.get(b.id) ?? [] })) });
  });
  r.get('/bugs/count', (_req, res) => {
    res.json({ open: (db.prepare("SELECT COUNT(*) AS n FROM bugs WHERE status = 'open'").get() as { n: number }).n });
  });

  r.post('/bugs', (req, res) => {
    const text = String(req.body?.text ?? '').trim(), files = pictures(req.body?.files);
    if (!files) return res.status(400).json({ error: 'Only pictures can be added, up to 5' });
    if (!mayAttach(db, req.user!, files)) return res.status(404).json({ error: 'not found' });
    if (!text && !files.length) return res.status(400).json({ error: 'Write what went wrong or add a picture' });
    if (text.length > MAX_TEXT) return res.status(400).json({ error: 'The text is too long' });
    const id = Number(db.prepare('INSERT INTO bugs (user_id, text, files) VALUES (?, ?, ?)').run(req.user!.id, text, JSON.stringify(files)).lastInsertRowid);
    const short = text.replace(/\s+/g, ' ').slice(0, 80);
    for (const a of db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1").all() as { id: number }[])
      notify(db, { to: a.id, from: req.user!.id, kind: 'bug', boardId: null, itemId: null, text: `${req.user!.name} reported a bug${short ? `: ${short}` : ''}` });
    res.json({ id });
  });

  r.patch('/bugs/:id', (req, res) => {
    const b = get(req.params.id);
    if (!b) return res.status(404).json({ error: 'not found' });
    if (!STATUS.includes(req.body?.status)) return res.status(400).json({ error: 'no such status' });
    db.prepare('UPDATE bugs SET status = ? WHERE id = ?').run(req.body.status, b.id);
    touch(b.id);
    res.json({ ok: true });
  });

  r.post('/bugs/:id/replies', (req, res) => {
    const b = get(req.params.id);
    if (!b) return res.status(404).json({ error: 'not found' });
    const text = String(req.body?.text ?? '').trim();
    if (!text) return res.status(400).json({ error: 'Write a reply first' });
    if (text.length > MAX_TEXT) return res.status(400).json({ error: 'The text is too long' });
    const id = Number(db.prepare('INSERT INTO bug_replies (bug_id, user_id, text) VALUES (?, ?, ?)').run(b.id, req.user!.id, text).lastInsertRowid);
    touch(b.id);
    res.json({ id });
  });

  r.delete('/bugs/:id', (req, res) => {
    const b = get(req.params.id);
    if (!b) return res.status(404).json({ error: 'not found' });
    if (b.user_id !== req.user!.id && req.user!.role !== 'admin') return res.status(403).json({ error: 'Only the author or an admin can delete this' });
    db.prepare('DELETE FROM bugs WHERE id = ?').run(b.id);
    res.json({ ok: true });
  });
  return r;
}
