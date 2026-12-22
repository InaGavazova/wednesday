// Locked out? On the server: npm run reset-password -- you@example.com
import { openDb } from '../src/server/db.js';
import { hashPassword, randomPassword } from '../src/server/auth.js';
import { revokeKeys } from '../src/server/apikeys.js';

try { process.loadEnvFile('.env'); } catch { /* no .env file */ }
const email = process.argv[2];
const db = openDb();
const u = email && (db.prepare('SELECT id, name FROM users WHERE email = ?').get(email) as { id: number; name: string } | undefined);
if (!u) {
  console.error(email ? `No account with the email ${email}.` : 'Usage: npm run reset-password -- you@example.com');
  process.exit(1);
}
const pw = randomPassword();
db.prepare("UPDATE users SET password_hash = ?, must_change_password = 1, temp_password_at = datetime('now'), active = 1 WHERE id = ?").run(hashPassword(pw), u.id);
db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
const keys = revokeKeys(db, u.id);
console.log(`Temporary password for ${u.name}: ${pw}\nIt works for 7 days and has to be changed at the first login.${keys ? `\nTheir ${keys} API key(s) no longer work.` : ''}`);
