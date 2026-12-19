// A safe copy of the database and the uploaded files, also while the app is running.
//   npm run backup                 -> backups/<date and time>/
//   npm run backup -- /some/folder -> /some/folder/<date and time>/
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

try { process.loadEnvFile('.env'); } catch { /* no .env file */ }
const src = process.env.DB_FILE || 'data/wednesday.db', uploads = process.env.UPLOAD_DIR || 'data/uploads';
if (!fs.existsSync(src)) { console.error(`There is no database at ${src}.`); process.exit(1); }
const dir = path.join(process.argv[2] || 'backups', new Date().toISOString().slice(0, 19).replace(/:/g, '-'));
fs.mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(src, { readOnly: true });
db.prepare('VACUUM INTO ?').run(path.join(dir, 'wednesday.db'));
db.close();
if (fs.existsSync(uploads)) fs.cpSync(uploads, path.join(dir, 'uploads'), { recursive: true });
console.log(`Saved to ${dir}`);
