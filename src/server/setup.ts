// First run: while there is no admin, the app shows a page that creates one. It asks for a code that is printed in the
// server's log, so a stranger who finds a fresh installation first cannot take it over.
import crypto from 'node:crypto';
import type { DB } from './db.js';

let code: string | null = null;
export const needsSetup = (db: DB) => !db.prepare("SELECT 1 FROM users WHERE role = 'admin' AND active = 1").get();
export const setupCode = () => (code ??= process.env.SETUP_CODE || crypto.randomBytes(9).toString('base64url'));
export function setupCodeOk(given: unknown) {
  const h = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(String(given ?? '').trim()), h(setupCode()));
}
