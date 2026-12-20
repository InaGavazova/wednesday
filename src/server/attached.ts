// Who may open an uploaded file: whoever can see a place where it is attached. Profile photos are for everyone who is logged in.
// A file is known by the random part of its name, 32 characters of a-f and 0-9. A place counts as soon as its text contains them,
// so mayAttach() must find them in every position too: whatever it overlooks would open the file.
import fs from 'node:fs';
import type { DB } from './db.js';
import type { User } from './auth.js';
import { boardLevel } from './perms.js';
import { UPLOADS } from './routes/files.js';

/** yes = attached where this person can see it, no = attached only elsewhere, free = not attached anywhere (yet). */
export function fileAccess(db: DB, user: User, file: string): 'yes' | 'no' | 'free' {
  const id = file.slice(0, 32);
  // everyone who is logged in sees the profile photos and the bug reports
  if (db.prepare('SELECT 1 FROM users WHERE substr(photo, 1, 32) = ? UNION ALL SELECT 1 FROM bugs WHERE instr(files, ?)').get(id, id)) return 'yes';
  const boards = db.prepare(`SELECT i.board_id AS id FROM updates u JOIN items i ON i.id = u.item_id WHERE instr(u.body, ?)
    UNION SELECT i.board_id FROM item_values v JOIN columns c ON c.id = v.column_id JOIN items i ON i.id = v.item_id WHERE c.type IN ('file', 'link') AND instr(v.value, ?)`)
    .all(id, id) as { id: number }[];
  if (!boards.length) return 'free';
  return boards.some(b => boardLevel(db, user, b.id) !== 'none') ? 'yes' : 'no';
}

/** Nobody gets into somebody else's file by writing its address in a place of their own. */
export function mayAttach(db: DB, user: User, v: unknown): boolean {
  const text = typeof v === 'string' ? v : JSON.stringify(v) ?? '', runs = text.match(/[a-f0-9]{32,}/g);
  if (!runs || !fs.existsSync(UPLOADS())) return true;
  const files = new Set(fs.readdirSync(UPLOADS()).map(f => f.slice(0, 32))), found = new Set<string>();
  for (const r of runs) for (let i = 0; i + 32 <= r.length; i++) { const id = r.slice(i, i + 32); if (files.has(id)) found.add(id); }
  return [...found].every(id => fileAccess(db, user, id) !== 'no');
}
