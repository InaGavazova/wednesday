import type { DB } from './db.js';
import { insertBoard, SCHEDULE } from './structure.js';

/** A personal schedule board, "<First name> Schedule", in Projects > Schedules. The board's meta.person links it to
 *  the person, who sees it as "My schedule". Returns the board id (the existing one when there is one already). */
export function createSchedule(db: DB, userId: number): number {
  const key = `s-u${userId}`;
  const have = db.prepare('SELECT id FROM boards WHERE key = ?').get(key) as { id: number } | undefined;
  if (have) return have.id;
  const first = (db.prepare('SELECT name FROM users WHERE id = ?').get(userId) as { name: string }).name.trim().split(/\s+/)[0];
  const ws = (db.prepare("SELECT id FROM workspaces WHERE key = 'projects'").get() as { id: number }).id;
  let f = db.prepare("SELECT id FROM folders WHERE workspace_id = ? AND name = 'Schedules'").get(ws) as { id: number } | undefined;
  if (!f) f = { id: Number(db.prepare("INSERT INTO folders (workspace_id, name, position) VALUES (?, 'Schedules', 0)").run(ws).lastInsertRowid) };
  const pos = (db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM boards WHERE workspace_id = ? AND folder_id = ?').get(ws, f.id) as { p: number }).p;
  return insertBoard(db, ws, f.id, pos, { ...SCHEDULE, key, name: `${first} Schedule` }, { person: userId });
}
