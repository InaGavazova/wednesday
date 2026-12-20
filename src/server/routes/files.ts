// File uploads (updates, knowledge hub cards, profile photos). Files live in data/uploads (git-ignored) and are served to logged-in users who can see where they are attached.
import { Router, raw } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DB } from '../db.js';
import { requireUser } from '../auth.js';
import { fileAccess } from '../attached.js';

export const UPLOADS = () => path.resolve(process.env.UPLOAD_DIR || 'data/uploads');
// Opened in the browser; everything else is only downloaded, because a page or an image with a script would run as the person who opens it.
const INLINE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', pdf: 'application/pdf', txt: 'text/plain; charset=utf-8',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav' };
const ID = /^[a-f0-9]{32}(\.[a-z0-9]{1,8})?$/;

export function fileRoutes(db: DB) {
  const r = Router();
  r.post('/uploads', requireUser(), raw({ type: () => true, limit: '25mb' }), (req, res) => {
    const name = decodeURIComponent(String(req.get('x-filename') ?? 'file')).replace(/[\\/\r\n]/g, '_').slice(0, 160) || 'file';
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Empty file' });
    const ext = (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? '').toLowerCase();
    const id = crypto.randomBytes(16).toString('hex') + (ext ? '.' + ext : '');
    fs.mkdirSync(UPLOADS(), { recursive: true });
    fs.writeFileSync(path.join(UPLOADS(), id), req.body);
    res.json({ id, name, url: `/api/files/${id}` });
  });
  r.get('/files/:id', requireUser(), (req, res) => {
    const id = String(req.params.id);
    if (!ID.test(id)) return res.status(404).json({ error: 'not found' });
    const f = path.join(UPLOADS(), id);
    if (!fs.existsSync(f) || fileAccess(db, req.user!, id) !== 'yes') return res.status(404).json({ error: 'not found' });
    const type = Object.hasOwn(INLINE, id.split('.')[1] ?? '') ? INLINE[id.split('.')[1]] : undefined;
    const n = String(req.query.n ?? id).replace(/["\r\n]/g, '_');
    res.setHeader('Content-Disposition', `${type ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(n)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', type ?? 'application/octet-stream');
    if (!type) res.setHeader('Content-Security-Policy', 'sandbox');
    res.sendFile(f);
  });
  return r;
}
