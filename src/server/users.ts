import type { DB } from './db.js';
import { hashPassword, randomPassword } from './auth.js';
import { grantDefaultMemberRights } from './seed.js';

/** Create an account. Without a password it gets a random temporary one, to be changed at the first login. */
export function createUser(db: DB, o: { name: string; email: string; role: 'admin' | 'member'; password?: string; mustChange?: boolean }) {
  const pw = o.password ?? randomPassword();
  const temp = o.mustChange === false ? 0 : 1;
  const r = db.prepare(`INSERT INTO users (name, email, role, password_hash, must_change_password, temp_password_at) VALUES (?, ?, ?, ?, ?, CASE WHEN ? THEN datetime('now') END)`)
    .run(o.name, o.email, o.role, hashPassword(pw), temp, temp);
  const id = Number(r.lastInsertRowid);
  if (o.role === 'member') grantDefaultMemberRights(db, id);
  return { id, password: pw };
}
