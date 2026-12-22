import { createSchedule } from '../schedules.js';
import { Router } from 'express';
import { mayAttach } from '../attached.js';
import type { DB } from '../db.js';
import type { Request, Response } from 'express';
import { FailLimiter } from '../limiter.js';
import { TEMP_PASSWORD_DAYS, USER_COLS, createSession, destroyOtherSessions, destroySession, hashPassword, randomPassword, requireAdmin, requireUser, verifyPassword, type User, humanOnly, asAdmin } from '../auth.js';
import { createUser } from '../users.js';
import { needsSetup, setupCodeOk } from '../setup.js';
import { cleanBranding, getBranding, setBranding } from '../branding.js';
import { seedDemo } from '../demo.js';
import { revokeKeys } from '../apikeys.js';

const JOBS = ['designer', 'developer', 'manager', 'marketing', 'sales', 'finance', 'support', 'agent', 'other'];
/** Users panel fields. */
function applyProfile(db: DB, id: number, b: any) {
  if (typeof b.department === 'string') db.prepare('UPDATE users SET department = ? WHERE id = ?').run(b.department.trim().slice(0, 120), id);
  if (typeof b.job === 'string' && (JOBS.includes(b.job) || b.job === '')) db.prepare('UPDATE users SET job = ? WHERE id = ?').run(b.job, id);
  if (b.kind === 'agent' || b.kind === 'person') {
    db.prepare('UPDATE users SET kind = ? WHERE id = ?').run(b.kind, id);
    if (b.kind === 'agent') db.prepare("UPDATE users SET job = 'agent' WHERE id = ?").run(id);
  }
  if (typeof b.email === 'string' && b.email.trim() && !db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').get(b.email.trim(), id))
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(b.email.trim(), id);
}

export function authRoutes(db: DB) {
  const r = Router();
  const limiter = new FailLimiter(); // shared by login and "current password"
  const blocked = (req: Request, res: Response, email: string) => {
    const s = limiter.wait(req.ip, email);
    if (!s) return false;
    const m = Math.ceil(s / 60);
    res.set('Retry-After', String(s)).status(429).json({ error: `Too many attempts, try again in ${m} minute${m === 1 ? '' : 's'}` });
    return true;
  };

  r.post('/login', humanOnly, (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'email and password required' });
    if (blocked(req, res, email)) return;
    const u = db.prepare(`SELECT ${USER_COLS}, password_hash, COALESCE(temp_password_at, created_at) < datetime('now', '-${TEMP_PASSWORD_DAYS} days') AS temp_old FROM users WHERE email = ?`).get(email.trim()) as (User & { password_hash: string; temp_old: number }) | undefined;
    if (!u || !u.active || !verifyPassword(password, u.password_hash)) { limiter.fail(req.ip, email); return res.status(401).json({ error: 'Wrong email or password' }); }
    // agents are exempt: nobody sits at the login page for them
    if (u.must_change_password && u.temp_old && u.kind !== 'agent') return res.status(401).json({ error: 'Temporary password expired, ask an admin for a new one' });
    limiter.ok(email);
    createSession(db, res, u.id);
    const { password_hash: _ph, temp_old: _to, ...user } = u;
    res.json({ user });
  });

  // First run: create the admin account (only while there is none). Needs the code printed in the server log.
  r.post('/setup', humanOnly, (req, res) => {
    if (!needsSetup(db)) return res.status(409).json({ error: 'This installation already has an admin. Log in instead.' });
    if (blocked(req, res, 'setup')) return;
    const name = String(req.body?.name ?? '').trim(), email = String(req.body?.email ?? '').trim(), password = String(req.body?.password ?? '');
    if (!setupCodeOk(req.body?.code)) { limiter.fail(req.ip, 'setup'); return res.status(403).json({ error: 'The setup code is wrong. It is printed in the server log.' }); }
    if (!name || name.length > 80) return res.status(400).json({ error: 'Write your name' });
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Write a valid email' });
    if (password.length < 8) return res.status(400).json({ error: 'The password must be at least 8 characters' });
    const u = createUser(db, { name, email, role: 'admin', password, mustChange: false });
    const sys = req.body?.system ? cleanBranding(getBranding(db), { name: req.body.system }) : null;
    if (sys && typeof sys !== 'string') setBranding(db, sys);
    createSchedule(db, u.id);
    if (req.body?.demo === true) seedDemo(db, u.id);
    createSession(db, res, u.id);
    res.json({ user: db.prepare(`SELECT ${USER_COLS} FROM users WHERE id = ?`).get(u.id) });
  });

  r.post('/logout', humanOnly, (req, res) => {
    destroySession(db, req, res);
    res.json({ ok: true });
  });

  r.get('/me', (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'login required' });
    res.json({ user: req.user });
  });

  r.post('/me/password', humanOnly, requireUser(true), (req, res) => {
    const { current, next } = req.body ?? {};
    if (typeof next !== 'string' || next.length < 8) return res.status(400).json({ error: 'The new password must be at least 8 characters' });
    if (blocked(req, res, req.user!.email)) return;
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string };
    if (!verifyPassword(String(current ?? ''), row.password_hash)) { limiter.fail(req.ip, req.user!.email); return res.status(400).json({ error: 'Current password is wrong' }); }
    limiter.ok(req.user!.email);
    if (current === next) return res.status(400).json({ error: 'Choose a new password' });
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, temp_password_at = NULL WHERE id = ?').run(hashPassword(next), req.user!.id);
    destroyOtherSessions(db, req, req.user!.id);
    revokeKeys(db, req.user!.id);
    res.json({ ok: true });
  });

  // Team list: everyone logged in sees names (needed for people columns and @mentions).
  r.get('/users', requireUser(), (req, res) => {
    const admin = asAdmin(req);
    const rows = db.prepare(`SELECT ${admin ? USER_COLS : 'id, name, role, active, photo, job, department, kind'} FROM users ORDER BY name`).all() as any[];
    res.json({ users: rows });
  });

  r.post('/users', requireAdmin, (req, res) => {
    const { name, email, role } = req.body ?? {};
    if (!name || !email) return res.status(400).json({ error: 'name and email required' });
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'This email already has an account' });
    const out = createUser(db, { name, email, role: role === 'admin' ? 'admin' : 'member' });
    applyProfile(db, out.id, req.body ?? {});
    // invite flow: access (workspaces / boards + level) and an own schedule
    const acc = Array.isArray(req.body?.access) ? req.body.access : [];
    for (const g of acc) {
      const wsId = Number(g?.workspace_id), bId = g?.board_id ? Number(g.board_id) : null, lv = g?.level === 'edit' ? 'edit' : 'view';
      if (!db.prepare('SELECT 1 FROM workspaces WHERE id = ?').get(wsId)) continue;
      if (bId && !db.prepare('SELECT 1 FROM boards WHERE id = ? AND workspace_id = ?').get(bId, wsId)) continue;
      db.prepare('DELETE FROM permissions WHERE user_id = ? AND workspace_id = ? AND board_id IS ?').run(out.id, wsId, bId);
      db.prepare('INSERT INTO permissions (user_id, workspace_id, board_id, level) VALUES (?, ?, ?, ?)').run(out.id, wsId, bId, lv);
    }
    let schedule: number | undefined;
    if (req.body?.schedule === true && req.body?.kind !== 'agent') {
      schedule = createSchedule(db, out.id);
      db.prepare('UPDATE boards SET created_by = ? WHERE id = ? AND created_by IS NULL').run(req.user!.id, schedule);
      // they see their own schedule (boardLevel lets the owner edit it)
      const ws = (db.prepare('SELECT workspace_id FROM boards WHERE id = ?').get(schedule) as { workspace_id: number }).workspace_id;
      db.prepare("INSERT INTO permissions (user_id, workspace_id, board_id, level) SELECT ?, ?, ?, 'view' WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE user_id = ? AND workspace_id = ? AND (board_id IS NULL OR board_id = ?))").run(out.id, ws, schedule, out.id, ws, schedule);
    }
    res.json({ id: out.id, temporaryPassword: out.password, schedule });
  });

  // Profile : every person edits their own photo, name, email and settings.
  r.patch('/me', humanOnly, requireUser(), (req, res) => {
    const { name, email, photo, prefs } = req.body ?? {};
    if (typeof photo === 'string' && !mayAttach(db, req.user!, photo)) return res.status(404).json({ error: 'not found' });
    const id = req.user!.id;
    if (typeof email === 'string' && email.trim() && email.trim() !== req.user!.email) {
      if (!/^[^@\s]+@[^@\s]+$/.test(email.trim())) return res.status(400).json({ error: 'That email does not look right' });
      if (db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').get(email.trim(), id)) return res.status(409).json({ error: 'This email already has an account' });
      db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email.trim(), id);
    }
    if (typeof name === 'string' && name.trim()) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name.trim(), id);
    if (photo === null || (typeof photo === 'string' && /^[a-f0-9]{32}(\.[a-z0-9]{1,8})?$/.test(photo))) db.prepare('UPDATE users SET photo = ? WHERE id = ?').run(photo, id);
    if (prefs && typeof prefs === 'object') {
      const cur = JSON.parse(req.user!.prefs || '{}');
      const next = { ...cur, ...(typeof prefs.start === 'string' ? { start: prefs.start.slice(0, 40) } : {}), ...(typeof prefs.notifyEmail === 'boolean' ? { notifyEmail: prefs.notifyEmail } : {}), ...(typeof prefs.calz === 'number' && prefs.calz >= 0.75 && prefs.calz <= 2.5 ? { calz: prefs.calz } : {}) };
      db.prepare('UPDATE users SET prefs = ? WHERE id = ?').run(JSON.stringify(next), id);
    }
    res.json({ user: db.prepare(`SELECT ${USER_COLS} FROM users WHERE id = ?`).get(id) });
  });

  r.patch('/users/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const u = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
    if (!u) return res.status(404).json({ error: 'not found' });
    const { name, role, active, resetPassword } = req.body ?? {};
    if (typeof req.body?.email === 'string') {
      const em = req.body.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return res.status(400).json({ error: 'That email does not look right' });
      if (db.prepare('SELECT 1 FROM users WHERE lower(email) = ? AND id != ?').get(em, id)) return res.status(409).json({ error: 'Another person already uses this email' });
      req.body.email = em;
    }
    applyProfile(db, id, req.body ?? {});
    if (id === req.user!.id && (role === 'member' || active === false)) return res.status(400).json({ error: 'You cannot remove your own admin access' });
    if (typeof name === 'string' && name.trim()) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name.trim(), id);
    if (role === 'admin' || role === 'member') db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
    if (typeof active === 'boolean') {
      db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, id);
      if (!active) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
        revokeKeys(db, id);
      }
    }
    let temporaryPassword: string | undefined;
    if (resetPassword) {
      temporaryPassword = randomPassword();
      db.prepare(`UPDATE users SET password_hash = ?, must_change_password = 1, temp_password_at = datetime('now') WHERE id = ?`).run(hashPassword(temporaryPassword), id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      revokeKeys(db, id);
    }
    res.json({ ok: true, temporaryPassword });
  });

  // Delete a person, only when nothing in the boards is theirs (else: Deactivate keeps the history)
  r.delete('/users/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user!.id) return res.status(400).json({ error: 'You cannot delete yourself' });
    if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) return res.status(404).json({ error: 'not found' });
    const n = (q: string, ...a: any[]) => (db.prepare(q).get(...a) as { n: number }).n;
    // items where they are a person (owner, People...) and their updates count; rows they only created do not (created_by is cleared)
    const items = 0
      + n("SELECT COUNT(*) AS n FROM item_values v JOIN columns c ON c.id = v.column_id WHERE c.type = 'people' AND EXISTS (SELECT 1 FROM json_each(v.value) WHERE json_each.value = ?)", id);
    const ups = n('SELECT COUNT(*) AS n FROM updates WHERE user_id = ?', id);
    if (items || ups) return res.status(409).json({ error: `${items} item${items === 1 ? '' : 's'} and ${ups} update${ups === 1 ? '' : 's'} belong to this person. Deactivate them instead, so the history stays.`, items, updates: ups });
    for (const q of ['UPDATE items SET created_by = NULL WHERE created_by = ?', 'UPDATE boards SET created_by = NULL WHERE created_by = ?', 'UPDATE activity SET user_id = NULL WHERE user_id = ?', 'UPDATE notifications SET from_user_id = NULL WHERE from_user_id = ?'])
      db.prepare(q).run(id);
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // Rights: whole workspace (board_id null) or a single board, level view/edit; 'none' removes.
  r.get('/permissions', requireAdmin, (req, res) => {
    const userId = Number(req.query.user_id);
    res.json({ permissions: db.prepare('SELECT workspace_id, board_id, level FROM permissions WHERE user_id = ?').all(userId) });
  });

  r.put('/permissions', requireAdmin, (req, res) => {
    const { user_id, workspace_id, board_id, level } = req.body ?? {};
    const boardId = board_id == null ? null : Number(board_id);
    if (boardId != null) {
      const b = db.prepare('SELECT workspace_id FROM boards WHERE id = ?').get(boardId) as { workspace_id: number } | undefined;
      if (!b || b.workspace_id !== Number(workspace_id)) return res.status(400).json({ error: 'board is not in this workspace' });
    }
    db.prepare('DELETE FROM permissions WHERE user_id = ? AND workspace_id = ? AND board_id IS ?').run(user_id, workspace_id, boardId);
    if (level === 'view' || level === 'edit') {
      db.prepare('INSERT INTO permissions (user_id, workspace_id, board_id, level) VALUES (?, ?, ?, ?)').run(user_id, workspace_id, boardId, level);
    }
    res.json({ ok: true });
  });

  return r;
}
