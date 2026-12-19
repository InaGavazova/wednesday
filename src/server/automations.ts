// Board automations ("when X then Y"), stored per board as JSON (see structure.ts).
// Runs on the server so every client and every agent gets the same behaviour.
import type { DB } from './db.js';
import { logActivity, moveItemToBoard, copyValues } from './routes/board-engine.js';
import { notify } from './routes/updates.js';

export type Auto = { s: string; on: string; col?: string; val?: string; grp?: string; act?: string; to?: string; live: boolean;
  // rules built in the app (Admin > Automations): target column / value / group / people / message
  tcol?: string; tval?: string; tgrp?: string; users?: number[]; msg?: string; mine?: boolean;
  // condition "and only if <ccol> is <cval>"
  ccol?: string; cval?: string; admins?: boolean };
export type AutoResult = { done: string[]; removed?: boolean; movedTo?: number; to?: { id: number; name: string } };
const boardName = (db: DB, id: number) => (db.prepare('SELECT name FROM boards WHERE id = ?').get(id) as { name: string } | undefined)?.name ?? '';

const autosOf = (db: DB, boardId: number) =>
  JSON.parse((db.prepare('SELECT automations FROM boards WHERE id = ?').get(boardId) as { automations: string }).automations) as Auto[];

/** Readable value of a cell: status label, people names, text, date... */
export function cellText(db: DB, itemId: number, boardId: number, colTitle: string): string {
  const c = db.prepare('SELECT id, type, settings FROM columns WHERE board_id = ? AND title = ? AND is_subitem = 0').get(boardId, colTitle) as { id: number; type: string; settings: string } | undefined;
  if (!c) return '';
  const r = db.prepare('SELECT value FROM item_values WHERE item_id = ? AND column_id = ?').get(itemId, c.id) as { value: string } | undefined;
  if (!r) return '';
  const v = JSON.parse(r.value);
  if (c.type === 'status') return JSON.parse(c.settings).labels?.find((l: any) => l.id === v)?.label ?? '';
  if (c.type === 'dropdown') return (v as number[]).map(i => JSON.parse(c.settings).options?.find((o: any) => o.id === i)?.label ?? '').join(', ');
  if (c.type === 'people') return (v as number[]).map(u => (db.prepare('SELECT name FROM users WHERE id = ?').get(u) as any)?.name ?? '').join(', ');
  if (c.type === 'checkbox') return v ? 'checked' : '';
  if (typeof v === 'object') return v.url ?? v.from ?? '';
  return String(v);
}
const condOk = (db: DB, a: Auto, itemId: number, boardId: number) => {
  if (!a.ccol) return true;
  const t = cellText(db, itemId, boardId, a.ccol);
  return a.cval === '(empty)' ? !t : a.cval === '(not empty)' ? !!t : t.split(', ').includes(a.cval ?? '') || t === a.cval;
};

/** Create an item on another board (by key or id) in its first group; returns the new id. */
function createIn(db: DB, to: string, name: string, userId: number) {
  const t = db.prepare('SELECT id FROM boards WHERE key = ? OR id = ?').get(to, Number(to) || -1) as { id: number } | undefined;
  const g = t && db.prepare('SELECT id FROM groups WHERE board_id = ? ORDER BY position, id LIMIT 1').get(t.id) as { id: number } | undefined;
  if (!t || !g) return null;
  db.prepare('UPDATE items SET position = position + 1 WHERE group_id = ?').run(g.id);
  const id = Number(db.prepare('INSERT INTO items (board_id, group_id, name, position, created_by) VALUES (?, ?, ?, 0, ?)').run(t.id, g.id, name, userId).lastInsertRowid);
  return { id, board: t.id };
}

function act(db: DB, a: Auto, itemId: number, boardId: number, userId: number, out: AutoResult) {
  if (!condOk(db, a, itemId, boardId)) return;
  const item = db.prepare('SELECT name FROM items WHERE id = ?').get(itemId) as { name: string } | undefined;
  if (!item) return;
  if (a.act === 'delete') {
    db.prepare('DELETE FROM items WHERE id = ?').run(itemId);
    logActivity(db, boardId, null, userId, 'automation', { rule: a.s, item: item.name });
    out.removed = true;
  } else if (a.act === 'archive') {
    db.prepare("UPDATE items SET archived = 1, updated_at = datetime('now') WHERE id = ?").run(itemId);
    logActivity(db, boardId, itemId, userId, 'automation', { rule: a.s });
    out.removed = true;
  } else if (a.act === 'move' && a.to) {
    const t = db.prepare('SELECT id FROM boards WHERE key = ?').get(a.to) as { id: number } | undefined;
    // target group by name , else the first group
    const g = t && ((a.tgrp && db.prepare('SELECT id FROM groups WHERE board_id = ? AND name = ?').get(t.id, a.tgrp)) || db.prepare('SELECT id FROM groups WHERE board_id = ? ORDER BY position, id LIMIT 1').get(t.id)) as { id: number } | undefined;
    if (!t || !g) return;
    moveItemToBoard(db, itemId, boardId, t.id, g.id);
    logActivity(db, boardId, null, userId, 'automation', { rule: a.s, item: item.name });
    logActivity(db, t.id, itemId, userId, 'item_moved_in', { from_board: boardId, rule: a.s });
    out.removed = true;
    out.movedTo = t.id;
    out.to = { id: t.id, name: boardName(db, t.id) };
  } else if (a.act === 'set' && a.tcol) {
    const c = db.prepare('SELECT id, type, settings FROM columns WHERE board_id = ? AND title = ? AND is_subitem = 0').get(boardId, a.tcol) as { id: number; type: string; settings: string } | undefined;
    if (!c) return;
    let v: unknown = null;
    if (c.type === 'status') v = JSON.parse(c.settings).labels?.find((l: any) => l.label === a.tval)?.id ?? null;
    else if (c.type === 'date') v = new Date().toISOString().slice(0, 10);
    else if (c.type === 'checkbox') v = a.tval !== 'off' ? true : null;
    else if (c.type === 'people') v = a.users?.length ? a.users : null;
    else v = a.tval ?? null;
    if (v === null) db.prepare('DELETE FROM item_values WHERE item_id = ? AND column_id = ?').run(itemId, c.id);
    else db.prepare('INSERT INTO item_values (item_id, column_id, value) VALUES (?, ?, ?) ON CONFLICT(item_id, column_id) DO UPDATE SET value = excluded.value').run(itemId, c.id, JSON.stringify(v));
    if (c.type === 'people') for (const u of a.users ?? []) notify(db, { to: u, from: userId, kind: 'assigned', boardId, itemId, text: `Automation assigned you to "${item.name}"` });
    logActivity(db, boardId, itemId, userId, 'automation', { rule: a.s });
  } else if (a.act === 'group' && a.tgrp) {
    const g = db.prepare('SELECT id FROM groups WHERE board_id = ? AND name = ?').get(boardId, a.tgrp) as { id: number } | undefined;
    if (!g) return;
    db.prepare("UPDATE items SET group_id = ?, updated_at = datetime('now') WHERE id = ?").run(g.id, itemId);
    logActivity(db, boardId, itemId, userId, 'automation', { rule: a.s });
  } else if (a.act === 'create' && a.to) {
    const n = createIn(db, a.to, a.msg ? a.msg.replace('{name}', item.name) : item.name, userId);
    if (!n) return;
    copyValues(db, itemId, boardId, n.id, n.board);
    out.to = { id: n.board, name: boardName(db, n.board) };
    logActivity(db, n.board, n.id, userId, 'automation', { rule: a.s, from_item: item.name });
    logActivity(db, boardId, itemId, userId, 'automation', { rule: a.s });
  } else if (a.act === 'update') {
    db.prepare('INSERT INTO updates (item_id, user_id, body) VALUES (?, ?, ?)').run(itemId, userId, a.msg || a.s);
    logActivity(db, boardId, itemId, userId, 'automation', { rule: a.s });
  } else if (a.act === 'notify') {
    const admins = a.admins ? (db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1").all() as { id: number }[]).map(x => x.id) : [];
    for (const u of [...new Set([...(a.users ?? []), ...admins])]) notify(db, { to: u, from: userId, kind: 'automation', boardId, itemId, text: (a.msg || a.s) + ` · "${item.name}"` });
    logActivity(db, boardId, itemId, userId, 'automation', { rule: a.s });
  } else return;
  out.done.push(a.s);
}

/** Status (or any value) changed. */
export function onValueChange(db: DB, boardId: number, itemId: number, colTitle: string, label: string | null, userId: number): AutoResult {
  const out: AutoResult = { done: [] };
  const groupName = (db.prepare('SELECT g.name FROM items i LEFT JOIN groups g ON g.id = i.group_id WHERE i.id = ?').get(itemId) as { name: string } | undefined)?.name;
  for (const a of autosOf(db, boardId)) {
    if (!a.live) continue;
    const hit = (a.on === 'status' && a.col === colTitle && a.val === label) || (a.on === 'change' && (!a.col || a.col === colTitle));
    if (!hit) continue;
    if (a.grp && a.grp !== groupName) continue;
    act(db, a, itemId, boardId, userId, out);
    if (out.removed) break;
  }
  return out;
}

export function onButton(db: DB, boardId: number, itemId: number, colTitle: string, userId: number): AutoResult {
  const out: AutoResult = { done: [] };
  for (const a of autosOf(db, boardId)) {
    if (!a.live || a.on !== 'button' || a.col !== colTitle) continue;
    act(db, a, itemId, boardId, userId, out);
    if (out.removed) break;
  }
  return out;
}

/** Item created: "assign creator as <People column>". */
export function onCreate(db: DB, boardId: number, itemId: number, userId: number) {
  const out: AutoResult = { done: [] };
  for (const a of autosOf(db, boardId)) {
    if (a.live && a.on === 'create' && a.mine) {
      act(db, a, itemId, boardId, userId, out);
      if (out.removed) break;
      // an "assign <owner>" rule on creation keeps the creator too
      if (a.act === 'set' && ['Task owner', 'Owner', 'Person', 'People'].includes(a.tcol ?? '')) {
        const c = db.prepare("SELECT id FROM columns WHERE board_id = ? AND title = ? AND type = 'people' AND is_subitem = 0").get(boardId, String(a.tcol)) as { id: number } | undefined;
        const cur = c && db.prepare('SELECT value FROM item_values WHERE item_id = ? AND column_id = ?').get(itemId, c.id) as { value: string } | undefined;
        if (c && cur) db.prepare('UPDATE item_values SET value = ? WHERE item_id = ? AND column_id = ?').run(JSON.stringify([...new Set([userId, ...(JSON.parse(cur.value) as number[])])]), itemId, c.id);
      }
      continue;
    }
    if (!a.live || a.on !== 'create' || !a.col) continue;
    // built-in "assign creator" rule; people given while creating the item win
    const c = db.prepare("SELECT id FROM columns WHERE board_id = ? AND title = ? AND type = 'people'").get(boardId, a.col) as { id: number } | undefined;
    if (c) db.prepare('INSERT OR IGNORE INTO item_values (item_id, column_id, value) VALUES (?, ?, ?)').run(itemId, c.id, JSON.stringify([userId]));
  }
  return out;
}

/** Time-based rules, checked hourly: "when <date column> arrives" (once per item and date) and
 *  "every month on the 1st, create <name> in this board" (once per month).  */
export function runTimed(db: DB, now = new Date()) {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const firedRow = db.prepare("SELECT value FROM settings WHERE key = 'auto_fired'").get() as { value: string } | undefined;
  const fired: Record<string, 1> = firedRow ? JSON.parse(firedRow.value) : {};
  const admin = (db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get() as { id: number } | undefined)?.id;
  if (!admin) return 0;
  let n = 0;
  for (const b of db.prepare("SELECT id, automations FROM boards WHERE (automations LIKE '%\"on\":\"date\"%' OR automations LIKE '%\"on\":\"monthly\"%') AND archived = 0").all() as { id: number; automations: string }[]) {
    (JSON.parse(b.automations) as Auto[]).forEach((a, i) => {
      if (!a.live) return;
      if (a.on === 'date' && a.col) {
        const c = db.prepare("SELECT id FROM columns WHERE board_id = ? AND title = ? AND type IN ('date', 'timeline', 'week')").get(b.id, a.col) as { id: number } | undefined;
        if (!c) return;
        for (const r of db.prepare('SELECT v.item_id, v.value FROM item_values v JOIN items it ON it.id = v.item_id WHERE v.column_id = ? AND it.archived = 0').all(c.id) as { item_id: number; value: string }[]) {
          const v = JSON.parse(r.value), d = typeof v === 'string' ? v : v?.from;
          const k = `${b.id}:${i}:${r.item_id}:${d}`;
          if (d !== today || fired[k]) continue;
          fired[k] = 1;
          const out: AutoResult = { done: [] };
          act(db, a, r.item_id, b.id, admin, out);
          n += out.done.length;
        }
      }
      if (a.on === 'monthly' && !a.act && a.msg && now.getDate() === 1) {
        const k = `${b.id}:${i}:${today.slice(0, 7)}`;
        if (fired[k]) return;
        fired[k] = 1;
        const it = createIn(db, String(b.id), a.msg || 'Monthly item', admin);
        if (it) { logActivity(db, b.id, it.id, admin, 'automation', { rule: a.s }); n++; }
      }
    });
  }
  db.prepare("INSERT INTO settings (key, value) VALUES ('auto_fired', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(fired));
  return n;
}
