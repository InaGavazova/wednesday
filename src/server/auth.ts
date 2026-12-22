import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DB } from './db.js';

export type User = { id: number; name: string; email: string; role: 'admin' | 'member'; must_change_password: number; active: number; photo?: string | null; department?: string; job?: string; kind?: string; prefs?: string };
declare global { namespace Express { interface Request { user?: User } } }

const COOKIE = 'wednesday_session';
const SESSION_DAYS = 30;
/** The cookie is marked Secure when the person came over https. COOKIE_SECURE=1 always does it, 0 never. */
const cookieOpts = (res: Response) => ({ httpOnly: true, sameSite: 'lax' as const, path: '/', secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE !== '0' : res.req.secure });
export const TEMP_PASSWORD_DAYS = 7;

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
export function verifyPassword(pw: string, stored: string | null): boolean {
  if (!stored) return false;
  const [kind, saltHex, hashHex] = stored.split('$');
  if (kind !== 'scrypt') return false;
  const hash = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
}
export function randomPassword() {
  return crypto.randomBytes(9).toString('base64url');
}

function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return;
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('='); // the token is plain hex
  }
}

export const USER_COLS = 'id, name, email, role, must_change_password, active, photo, department, job, kind, prefs';

export function createSession(db: DB, res: Response, userId: number) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + SESSION_DAYS * 864e5;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expires);
  res.cookie(COOKIE, token, { ...cookieOpts(res), maxAge: SESSION_DAYS * 864e5 });
}
export function destroySession(db: DB, req: Request, res: Response) {
  const t = readCookie(req, COOKIE);
  if (t) db.prepare('DELETE FROM sessions WHERE token = ?').run(t);
  res.clearCookie(COOKIE, cookieOpts(res));
}
/** After a password change: every other session of this person ends, this one stays. */
export function destroyOtherSessions(db: DB, req: Request, userId: number) {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(userId, readCookie(req, COOKIE) ?? '');
}

export function sessionMiddleware(db: DB) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const t = readCookie(req, COOKIE);
    if (t) {
      const u = db.prepare(`SELECT ${USER_COLS.split(', ').map(c => 'u.' + c).join(', ')} FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`).get(t, Date.now()) as User | undefined;
      if (u) req.user = { ...u };
    }
    next();
  };
}

/** The account itself (keys, password, profile, login, logout): only a person, never an API key.
 *  On the route, so every spelling of the address that reaches it (case, slashes) is covered. */
export function humanOnly(req: Request, res: Response, next: NextFunction) {
  if (req.apiKey) return res.status(403).json({ error: 'An API key cannot change the account. Log in to do that.' });
  next();
}

/** Public client links are made and stopped by a logged-in person only: a link made with a key would stay open after the key is gone. */
export function noKey(req: Request, res: Response, next: NextFunction) {
  if (req.apiKey) return res.status(403).json({ error: 'An API key cannot make or stop public client links. Log in to do that.' });
  next();
}

/** Logged in and password already changed (unless allowPending). */
export function requireUser(allowPending = false) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'login required' });
    if (!allowPending && req.user.must_change_password) return res.status(403).json({ error: 'password change required' });
    next();
  };
}
/** Admin powers (people, permissions, passwords, workspaces, branding, automations) need the admin in person.
 *  An API key keeps its person's rights on boards, items and updates, never the admin powers. */
export const asAdmin = (req: Request) => req.user?.role === 'admin' && !req.apiKey;
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: 'login required' });
  if (!asAdmin(req) || req.user.must_change_password) return res.status(403).json({ error: 'admin only' });
  next();
}
