// The only place that stores cells. A file or link cell gives everyone who sees the board access to the uploaded file it names
// (see attached.ts), so no other code may write to item_values: a test checks that.
import type { DB } from './db.js';
import type { User } from './auth.js';
import { mayAttach } from './attached.js';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const OPENS: Record<string, (v: unknown) => boolean> = {
  link: v => isObj(v) && typeof v.url === 'string',
  file: v => Array.isArray(v) && v.every(f => isObj(f) && typeof f.url === 'string'),
};
const typeOf = (db: DB, column: number) => (db.prepare('SELECT type FROM columns WHERE id = ?').get(column) as { type: string } | undefined)?.type;

type Mode = 'replace' | 'keep'; // keep = a value that is already there stays
const store = (db: DB, item: number, column: number, json: string, mode: Mode) =>
  db.prepare(`INSERT OR ${mode === 'keep' ? 'IGNORE' : 'REPLACE'} INTO item_values (item_id, column_id, value) VALUES (?, ?, ?)`).run(item, column, json);

/** Store a value on behalf of a person. false = not stored: the person may not open the file, or a file or link column got something else. */
export function writeCell(db: DB, userId: number, item: number, column: number, value: unknown, mode: Mode = 'replace'): boolean {
  const type = typeOf(db, column);
  if (!type) return false;
  if (OPENS[type]) {
    const user = db.prepare('SELECT id, role, kind FROM users WHERE id = ?').get(userId) as User | undefined;
    if (!user || !OPENS[type](value) || !mayAttach(db, user, value)) return false;
  }
  store(db, item, column, JSON.stringify(value), mode);
  return true;
}

/** Carry a stored value (JSON) over from another cell, or back from the undo log. Only a file or link cell can become one:
 *  its file was checked when it was written, the text of any other cell was not. */
export function carryCell(db: DB, item: number, column: number, json: string, fromType: string | undefined, mode: Mode = 'replace'): boolean {
  const type = typeOf(db, column);
  if (!type || (OPENS[type] && type !== fromType)) return false;
  store(db, item, column, json, mode);
  return true;
}
