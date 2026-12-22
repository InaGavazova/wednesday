import { carryCell, writeCell } from '../values.js';
import { localDay } from '../day.js';
import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { DB } from '../db.js';
import { requireUser } from '../auth.js';
import { atLeast, boardLevel, type Level } from '../perms.js';
import { notify } from './updates.js';
import { onButton, onCreate, onValueChange } from '../automations.js';
import { DEFAULT_LABELS } from '../structure.js';
import { projectSync } from '../projects.js';
import { cleanColor, cleanFiles, cleanLink, cleanSettings } from '../clean.js';
import { usdRate, usdToEur } from '../fx.js';

export const COLUMN_TYPES = ['text', 'long_text', 'status', 'people', 'date', 'timeline', 'numbers', 'link', 'dropdown', 'checkbox', 'file', 'email', 'formula', 'button', 'board_relation', 'mirror', 'phone', 'rating', 'tags', 'creation_log', 'last_updated', 'item_id', 'progress', 'hour', 'week', 'dependency'] as const;
export type ColumnType = typeof COLUMN_TYPES[number];

export const DEFAULT_STATUS = Object.entries(DEFAULT_LABELS).map(([label, color], id) => ({ id, label, color }));
export const GROUP_COLORS = ['#579BFC', '#FFCB00', '#DF2F4A', '#00C875', '#A25DDC', '#FDAB3D', '#66CCFF', '#C4C4C4'];

function defaultSettings(type: string) {
  if (type === 'status') return { labels: DEFAULT_STATUS };
  if (type === 'dropdown') return { options: [] };
  if (type === 'numbers') return { unit: '', unit_after: false, summary: '' };
  if (type === 'formula') return { formula: '', unit: '', summary: '' };
  if (type === 'button') return { label: 'Click' };
  return {};
}

export function logActivity(db: DB, boardId: number, itemId: number | null, userId: number, action: string, detail: unknown = {}) {
  db.prepare('INSERT INTO activity (board_id, item_id, user_id, action, detail) VALUES (?, ?, ?, ?, ?)').run(boardId, itemId, userId, action, JSON.stringify(detail));
}

/** A new board starts: one group and Person / Status / Date columns. */
export function setupNewBoard(db: DB, boardId: number) {
  db.prepare('INSERT INTO groups (board_id, name, color, position) VALUES (?, ?, ?, 0)').run(boardId, 'Group Title', '#579bfc');
  const ins = db.prepare('INSERT INTO columns (board_id, title, type, settings, position) VALUES (?, ?, ?, ?, ?)');
  ins.run(boardId, 'Person', 'people', '{}', 0);
  ins.run(boardId, 'Status', 'status', JSON.stringify(defaultSettings('status')), 1);
  ins.run(boardId, 'Date', 'date', '{}', 2);
}

/** Target board of a Connect boards column (settings.board_id, or settings.board_key for the starting boards). */
export function relBoard(db: DB, settings: any, selfBoard: number): number | null {
  if (settings.board_id) return Number(settings.board_id);
  if (settings.board_key) return (db.prepare('SELECT id FROM boards WHERE key = ?').get(settings.board_key) as { id: number } | undefined)?.id ?? null;
  return null;
}

/** Validate a cell value for its column type. Returns the normalised value, or null to clear. */
function normaliseValue(type: string, settings: any, v: any): any {
  if (v === null || v === undefined || v === '') return null;
  switch (type) {
    case 'text': case 'long_text': case 'email': return String(v);
    case 'phone': { const p = String(v).trim(); if (!/^[+\d][\d\s().-]{3,}$/.test(p)) throw new Error('not a phone number'); return p; }
    case 'rating': { const n = Math.round(Number(v)); if (!(n >= 0 && n <= 5)) throw new Error('rating is 0 to 5'); return n || null; }
    case 'tags': { const t = [...new Set((Array.isArray(v) ? v : String(v).split(',')).map((x: any) => String(x).trim().replace(/^#/, '')).filter(Boolean))]; return t.length ? t : null; }
    case 'hour': { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v).trim()); if (!m || +m[1] > 23 || +m[2] > 59) throw new Error('hour must be HH:MM'); return `${m[1].padStart(2, '0')}:${m[2]}`; }
    case 'week': { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw new Error('week needs a date'); const d = new Date(String(v) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); }
    case 'numbers': { const n = Number(v); if (!Number.isFinite(n)) throw new Error('not a number'); return n; }
    case 'checkbox': return v ? true : null;
    case 'date': if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw new Error('date must be YYYY-MM-DD'); return String(v);
    case 'timeline': {
      const { from, to } = v ?? {};
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error('timeline needs from and to dates');
      return from <= to ? { from, to } : { from: to, to: from };
    }
    case 'status': {
      const id = Number(v);
      if (!(settings.labels ?? []).some((l: any) => l.id === id)) throw new Error('unknown status label');
      return id;
    }
    case 'dropdown': {
      const ids = (Array.isArray(v) ? v : [v]).map(Number);
      const known = new Set((settings.options ?? []).map((o: any) => o.id));
      if (ids.some(i => !known.has(i))) throw new Error('unknown dropdown option');
      return ids.length ? ids : null;
    }
    case 'people': { const ids = (Array.isArray(v) ? v : [v]).map(Number).filter(Number.isFinite); return ids.length ? ids : null; }
    case 'board_relation': case 'dependency': { const ids = [...new Set((Array.isArray(v) ? v : [v]).map(Number).filter(Number.isFinite))]; return ids.length ? ids : null; }
    case 'link': {
      const url = typeof v === 'string' ? v : v.url;
      if (!url) return null;
      return { url: cleanLink(url), text: typeof v === 'object' && v.text ? String(v.text) : '' };
    }
    case 'file': return cleanFiles(v);
    default: return null; // calculated columns hold no value
  }
}

type BoardRow = { id: number; workspace_id: number; name: string };

export function boardEngineRoutes(db: DB) {
  const r = Router();
  r.use(requireUser());

  // Boards marked open_add (Knowledge Hub): anyone who can see the board may add entries and change their own.
  const openAdd = (boardId: number) => !!JSON.parse((db.prepare('SELECT meta FROM boards WHERE id = ?').get(boardId) as { meta: string } | undefined)?.meta || '{}').open_add;
  const needOwn = (req: Request, res: Response, boardId: number, createdBy: number | null) =>
    openAdd(boardId) && createdBy === req.user!.id && atLeast(boardLevel(db, req.user!, boardId), 'view') ? true : need(req, res, boardId, 'edit');
  const need = (req: Request, res: Response, boardId: number, lvl: Level) => {
    const b = db.prepare('SELECT id FROM boards WHERE id = ?').get(boardId);
    if (!b) { res.status(404).json({ error: 'not found' }); return false; }
    if (!atLeast(boardLevel(db, req.user!, boardId), lvl)) { res.status(403).json({ error: lvl === 'edit' ? 'no edit right' : 'no access' }); return false; }
    return true;
  };
  const boardOf = (table: 'groups' | 'columns' | 'items', id: number) =>
    (db.prepare(`SELECT board_id FROM ${table} WHERE id = ?`).get(id) as { board_id: number } | undefined)?.board_id;

  /** Why these linked items may not be stored in a Connect boards / Dependency cell, or null when they may. */
  const relProblem = (req: Request, col: any, itemId: number, ids: number[]): { status: number; error: string } | null => {
    const tb = col.type === 'dependency' ? col.board_id : relBoard(db, JSON.parse(col.settings), col.board_id);
    if (!tb) return { status: 400, error: 'choose the board to connect first' };
    if (!atLeast(boardLevel(db, req.user!, tb), 'view')) return { status: 403, error: 'no access to the connected board' };
    const q = db.prepare('SELECT 1 FROM items WHERE id = ? AND board_id = ?');
    return ids.some(x => !q.get(x, tb) || x === itemId) ? { status: 400, error: 'item is not on the connected board' } : null;
  };
  /** A column may only be connected to a board the person can open. */
  const mayConnect = (req: Request, settings: any, boardId: number, before: number | null = null) => {
    const tb = relBoard(db, settings, boardId);
    return !tb || tb === before || atLeast(boardLevel(db, req.user!, tb), 'view');
  };

  r.get('/boards/:id/full', (req, res) => {
    const id = Number(req.params.id);
    if (!need(req, res, id, 'view')) return;
    const raw = db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as any;
    const board = { ...raw, views: JSON.parse(raw.views), automations: JSON.parse(raw.automations), meta: JSON.parse(raw.meta) } as BoardRow;
    const groups = db.prepare('SELECT * FROM groups WHERE board_id = ? ORDER BY position, id').all(id);
    const columns = (db.prepare('SELECT * FROM columns WHERE board_id = ? ORDER BY is_subitem, position, id').all(id) as any[])
      .map(c => ({ ...c, settings: JSON.parse(c.settings) }));
    const items = db.prepare('SELECT id, group_id, parent_id, name, position, created_by, created_at, updated_at FROM items WHERE board_id = ? AND archived = 0 ORDER BY position, id').all(id) as any[];
    const vals = db.prepare('SELECT v.item_id, v.column_id, v.value FROM item_values v JOIN items i ON i.id = v.item_id WHERE i.board_id = ?').all(id) as any[];
    const byItem = new Map<number, Record<number, unknown>>();
    for (const v of vals) {
      if (!byItem.has(v.item_id)) byItem.set(v.item_id, {});
      byItem.get(v.item_id)![v.column_id] = JSON.parse(v.value);
    }
    // Connect boards / Dependency: names of linked items; Mirror: the linked items' value in a chosen column.
    const linked: Record<number, { name: string; board_id: number }> = {};
    // only from boards this person can open: somebody else may have made the connection
    const seen = new Map<number, boolean>();
    const canSee = (b: number) => { if (!seen.has(b)) seen.set(b, boardLevel(db, req.user!, b) !== 'none'); return seen.get(b)!; };
    const nameQ = db.prepare('SELECT id, name, board_id FROM items WHERE id = ?');
    for (const c of columns.filter(c => c.type === 'board_relation' || c.type === 'dependency'))
      for (const it of items) for (const x of (byItem.get(it.id)?.[c.id] as number[] | undefined) ?? []) {
        const r = nameQ.get(x) as any; if (r && canSee(r.board_id)) linked[x] = { name: r.name, board_id: r.board_id };
      }
    for (const m of columns.filter(c => c.type === 'mirror')) {
      const rel = columns.find(c => c.id === Number(m.settings.rel) || (m.settings.rel_title && c.title === m.settings.rel_title));
      if (!rel) continue;
      const tb = relBoard(db, rel.settings, id);
      const tc = tb && canSee(tb) ? db.prepare('SELECT id, type, settings FROM columns WHERE board_id = ? AND title = ?').get(tb, m.settings.col ?? '') as any : null;
      if (!tc) continue;
      const ts = JSON.parse(tc.settings);
      for (const it of items) {
        const ids = (byItem.get(it.id)?.[rel.id] as number[] | undefined) ?? [];
        if (!ids.length) continue;
        const raw = ids.map(x => (db.prepare('SELECT value FROM item_values WHERE item_id = ? AND column_id = ?').get(x, tc.id) as { value: string } | undefined)?.value).filter(Boolean).map(v => JSON.parse(v!));
        let out: unknown;
        if (tc.type === 'numbers' || tc.type === 'formula') out = raw.reduce((a: number, v: any) => a + (Number(v) || 0), 0);
        else out = raw.map((v: any) => tc.type === 'status' ? ts.labels?.find((l: any) => l.id === v)?.label ?? ''
          : tc.type === 'people' ? (v as number[]).map(u => (db.prepare('SELECT name FROM users WHERE id = ?').get(u) as any)?.name ?? '').join(', ')
          : typeof v === 'object' ? (v.url ?? v.from ?? '') : String(v)).filter(Boolean).join(', ');
        if (!byItem.has(it.id)) byItem.set(it.id, {});
        byItem.get(it.id)![m.id] = out;
      }
    }
    // Board info popover: the owner is whoever created the board; boards without a known creator belong to the main admin
    const owner = (board as any).created_by ?? (db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1").get() as { id: number } | undefined)?.id ?? null;
    res.json({
      board: { ...board, owner_id: owner, level: boardLevel(db, req.user!, id) },
      groups, columns, linked,
      items: items.map(i => ({ ...i, values: byItem.get(i.id) ?? {} })),
    });
  });

  // One item: where it is (for agents, which often only know the item).
  r.get('/items/:id', (req, res) => {
    const it = db.prepare('SELECT i.id, i.name, i.board_id, b.name AS board, i.group_id, g.name AS group_name, i.parent_id, i.archived, i.created_at, i.updated_at FROM items i JOIN boards b ON b.id = i.board_id LEFT JOIN groups g ON g.id = i.group_id WHERE i.id = ?').get(Number(req.params.id)) as any;
    if (!it || boardLevel(db, req.user!, it.board_id) === 'none') return res.status(404).json({ error: 'not found' });
    res.json({ item: it });
  });

  // Search item names and the text in their cells, on every board the person can see.
  r.get('/search', (req, res) => {
    const q = String(req.query.q ?? '').trim().toLowerCase();
    if (q.length < 2) return res.status(400).json({ error: 'Search for at least 2 characters' });
    const like = '%' + q.replace(/[\\%_]/g, c => '\\' + c) + '%';
    const rows = db.prepare(`SELECT DISTINCT i.id, i.name, i.board_id, b.name AS board, g.name AS group_name FROM items i JOIN boards b ON b.id = i.board_id LEFT JOIN groups g ON g.id = i.group_id
      LEFT JOIN item_values v ON v.item_id = i.id LEFT JOIN columns c ON c.id = v.column_id AND c.type IN ('text', 'long_text', 'email', 'phone', 'link', 'tags')
      WHERE i.archived = 0 AND b.archived = 0 AND b.kind = 'board' AND (lower(i.name) LIKE ? ESCAPE '\\' OR (c.id IS NOT NULL AND lower(v.value) LIKE ? ESCAPE '\\'))
      ORDER BY i.updated_at DESC LIMIT 500`).all(like, like) as { board_id: number }[];
    const seen = new Map<number, boolean>(), can = (b: number) => { if (!seen.has(b)) seen.set(b, boardLevel(db, req.user!, b) !== 'none'); return seen.get(b)!; };
    res.json({ items: rows.filter(r => can(r.board_id)).slice(0, 50) });
  });

  // Item names of a board, for the Connect boards / Dependency picker.
  r.get('/boards/:id/names', (req, res) => {
    const id = Number(req.params.id);
    if (!need(req, res, id, 'view')) return;
    res.json({ items: db.prepare('SELECT id, name FROM items WHERE board_id = ? AND archived = 0 AND parent_id IS NULL ORDER BY position, id').all(id) });
  });

  // ---- groups
  r.post('/boards/:id/groups', (req, res) => {
    const id = Number(req.params.id);
    // on open boards (Knowledge Hub) anyone with access can add their own category
    if (!(openAdd(id) && atLeast(boardLevel(db, req.user!, id), 'view')) && !need(req, res, id, 'edit')) return;
    const n = (db.prepare('SELECT COUNT(*) AS n FROM groups WHERE board_id = ?').get(id) as { n: number }).n;
    // new groups go to the top
    db.prepare('UPDATE groups SET position = position + 1 WHERE board_id = ?').run(id);
    const out = db.prepare('INSERT INTO groups (board_id, name, color, position) VALUES (?, ?, ?, 0)')
      .run(id, String(req.body?.name || 'New group'), cleanColor(req.body?.color, GROUP_COLORS[n % GROUP_COLORS.length]));
    logActivity(db, id, null, req.user!.id, 'group_created', { name: req.body?.name || 'New group' });
    res.json({ id: Number(out.lastInsertRowid) });
  });
  r.patch('/groups/:id', (req, res) => {
    const id = Number(req.params.id);
    const b = boardOf('groups', id);
    if (!b) return res.status(404).json({ error: 'not found' });
    if (!need(req, res, b, 'edit')) return;
    const { name, color, position } = req.body ?? {};
    if (color !== undefined && cleanColor(color, '') === '') return res.status(400).json({ error: 'A colour is written as #rrggbb' });
    if (typeof name === 'string' && name.trim()) db.prepare('UPDATE groups SET name = ? WHERE id = ?').run(name.trim(), id);
    if (color) db.prepare('UPDATE groups SET color = ? WHERE id = ?').run(color, id);
    if (typeof position === 'number') db.prepare('UPDATE groups SET position = ? WHERE id = ?').run(position, id);
    res.json({ ok: true });
  });
  r.delete('/groups/:id', (req, res) => {
    const id = Number(req.params.id);
    const b = boardOf('groups', id);
    if (!b) return res.status(404).json({ error: 'not found' });
    if (!need(req, res, b, 'edit')) return;
    db.prepare('DELETE FROM groups WHERE id = ?').run(id);
    logActivity(db, b, null, req.user!.id, 'group_deleted', { id });
    res.json({ ok: true });
  });

  // ---- columns
  r.post('/boards/:id/columns', (req, res) => {
    const id = Number(req.params.id);
    if (!need(req, res, id, 'edit')) return;
    const type = String(req.body?.type);
    if (!(COLUMN_TYPES as readonly string[]).includes(type)) return res.status(400).json({ error: 'unknown column type' });
    const sub = req.body?.is_subitem ? 1 : 0;
    const pos = (db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM columns WHERE board_id = ? AND is_subitem = ?').get(id, sub) as { p: number }).p;
    const settings = { ...defaultSettings(type), ...cleanSettings(req.body?.settings) };
    if (!mayConnect(req, settings, id)) return res.status(403).json({ error: 'no access to the connected board' });
    const out = db.prepare('INSERT INTO columns (board_id, title, type, settings, position, is_subitem) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, String(req.body?.title || type), type, JSON.stringify(settings), pos, sub);
    res.json({ id: Number(out.lastInsertRowid) });
  });
  r.patch('/columns/:id', (req, res) => {
    const id = Number(req.params.id);
    const b = boardOf('columns', id);
    if (!b) return res.status(404).json({ error: 'not found' });
    if (!need(req, res, b, 'edit')) return;
    const { title, settings, position, width, type } = req.body ?? {};
    const ns = settings && typeof settings === 'object' ? cleanSettings(settings) : null;
    const was = JSON.parse((db.prepare('SELECT settings FROM columns WHERE id = ?').get(id) as { settings: string }).settings);
    if (ns && !mayConnect(req, ns, b, relBoard(db, was, b))) return res.status(403).json({ error: 'no access to the connected board' });
    if (typeof title === 'string' && title.trim()) {
      const old = db.prepare('SELECT title FROM columns WHERE id = ?').get(id) as { title: string };
      db.prepare('UPDATE columns SET title = ? WHERE id = ?').run(title.trim(), id);
      renameColumnRefs(db, b, old.title, title.trim());
    }
    if (typeof type === 'string') {
      if (!(COLUMN_TYPES as readonly string[]).includes(type)) return res.status(400).json({ error: 'unknown column type' });
      changeColumnType(db, id, type, req.user!.id);
    }
    if (ns) db.prepare('UPDATE columns SET settings = ? WHERE id = ?').run(JSON.stringify(ns), id);
    if (typeof position === 'number') db.prepare('UPDATE columns SET position = ? WHERE id = ?').run(position, id);
    if (typeof width === 'number') db.prepare('UPDATE columns SET width = ? WHERE id = ?').run(Math.max(60, Math.min(600, width)), id);
    res.json({ ok: true });
  });
  r.delete('/columns/:id', (req, res) => {
    const id = Number(req.params.id);
    const b = boardOf('columns', id);
    if (!b) return res.status(404).json({ error: 'not found' });
    if (!need(req, res, b, 'edit')) return;
    db.prepare('DELETE FROM columns WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // ---- items and subitems
  r.post('/boards/:id/items', (req, res) => {
    const id = Number(req.params.id);
    if (!(openAdd(id) && atLeast(boardLevel(db, req.user!, id), 'view')) && !need(req, res, id, 'edit')) return;
    const parentId = req.body?.parent_id ? Number(req.body.parent_id) : null;
    let groupId: number | null = req.body?.group_id ? Number(req.body.group_id) : null;
    if (parentId) {
      const p = db.prepare('SELECT board_id, parent_id FROM items WHERE id = ?').get(parentId) as { board_id: number; parent_id: number | null } | undefined;
      if (!p || p.board_id !== id || p.parent_id) return res.status(400).json({ error: 'bad parent item' });
      groupId = null;
    } else {
      const g = groupId && db.prepare('SELECT board_id FROM groups WHERE id = ?').get(groupId) as { board_id: number } | undefined;
      if (!g || g.board_id !== id) return res.status(400).json({ error: 'bad group' });
    }
    const pos = (db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM items WHERE board_id = ? AND group_id IS ? AND parent_id IS ?').get(id, groupId, parentId) as { p: number }).p;
    const name = String(req.body?.name ?? '').trim() || (parentId ? 'Subitem' : 'New item');
    const out = db.prepare('INSERT INTO items (board_id, group_id, parent_id, name, position, created_by) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, groupId, parentId, name, pos, req.user!.id);
    const itemId = Number(out.lastInsertRowid);
    logActivity(db, id, itemId, req.user!.id, 'item_created', { name });
    // checkbox columns with a default (e.g. "Show in Gantt" is on for new rows)
    for (const c of db.prepare("SELECT id, settings FROM columns WHERE board_id = ? AND type = 'checkbox'").all(id) as { id: number; settings: string }[])
      if (JSON.parse(c.settings).default) writeCell(db, req.user!.id, itemId, c.id, true);
    // initial values sent by the client (e.g. a date when adding from the calendar)
    const init = req.body?.values;
    if (init && typeof init === 'object') for (const [cid, v] of Object.entries(init)) {
      const col = db.prepare('SELECT * FROM columns WHERE id = ? AND board_id = ?').get(Number(cid), id) as any;
      if (!col) continue;
      try { const nv = normaliseValue(col.type, JSON.parse(col.settings), v); if (nv !== null && !((col.type === 'board_relation' || col.type === 'dependency') && relProblem(req, col, itemId, nv))) writeCell(db, req.user!.id, itemId, col.id, nv); } catch { /* skip bad value */ }
    }
    // a new item belongs to whoever adds it: the first owner-like people column, unless somebody was given
    if (!parentId) {
      const oc = db.prepare("SELECT id FROM columns WHERE board_id = ? AND type = 'people' AND is_subitem = 0 AND title IN ('Task owner', 'Owner', 'Person', 'People') ORDER BY CASE title WHEN 'Task owner' THEN 0 WHEN 'Owner' THEN 1 ELSE 2 END, position LIMIT 1").get(id) as { id: number } | undefined;
      if (oc) writeCell(db, req.user!.id, itemId, oc.id, [req.user!.id], 'keep');
    }
    if (!parentId) onCreate(db, id, itemId, req.user!.id);
    const ps = parentId ? {} : projectSync(db, itemId, req.user!.id, true);
    res.json({ id: itemId, tree_changed: !!ps.createdBoard, created_board: ps.createdBoard });
  });

  r.patch('/items/:id', (req, res) => {
    const id = Number(req.params.id);
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as any;
    if (!item) return res.status(404).json({ error: 'not found' });
    if (!needOwn(req, res, item.board_id, item.created_by)) return;
    const { name, group_id, position, board_id } = req.body ?? {};
    let createdBoard: number | undefined;
    const ub = undoBegin(db, id);
    const moving = (board_id && Number(board_id) !== item.board_id) || (group_id && Number(group_id) !== item.group_id) || req.body?.archived === true;
    if (typeof name === 'string' && name.trim() && name.trim() !== item.name) {
      db.prepare("UPDATE items SET name = ?, updated_at = datetime('now') WHERE id = ?").run(name.trim(), id);
      logActivity(db, item.board_id, id, req.user!.id, 'renamed', { from: item.name, to: name.trim() });
      // "New item" renamed to "2002 | ..." is the usual way to add a project, so it creates the board like an insert
      const firstNumber = !/^\s*\d{3,}\b/.test(item.name) && /^\s*\d{3,}\b/.test(name.trim()) && !item.parent_id;
      createdBoard = projectSync(db, id, req.user!.id, firstNumber).createdBoard;
    }
    // Move to another board: needs edit on both boards; values carried over by column title + type.
    if (board_id && Number(board_id) !== item.board_id && !item.parent_id) {
      const target = Number(board_id);
      if (!need(req, res, target, 'edit')) return;
      const tg = group_id ? db.prepare('SELECT id FROM groups WHERE id = ? AND board_id = ?').get(Number(group_id), target) as { id: number } | undefined
        : db.prepare('SELECT id FROM groups WHERE board_id = ? ORDER BY position LIMIT 1').get(target) as { id: number } | undefined;
      if (!tg) return res.status(400).json({ error: 'target board has no such group' });
      moveItemToBoard(db, id, item.board_id, target, tg.id);
      logActivity(db, item.board_id, null, req.user!.id, 'item_moved_out', { name: item.name, to_board: target });
      logActivity(db, target, id, req.user!.id, 'item_moved_in', { from_board: item.board_id });
      return res.json({ ok: true, undo: undoCommit(db, ub, req.user!.id) });
    }
    if (group_id && Number(group_id) !== item.group_id && !item.parent_id) {
      const g = db.prepare('SELECT board_id, name FROM groups WHERE id = ?').get(Number(group_id)) as { board_id: number; name: string } | undefined;
      if (!g || g.board_id !== item.board_id) return res.status(400).json({ error: 'bad group' });
      db.prepare("UPDATE items SET group_id = ?, updated_at = datetime('now') WHERE id = ?").run(Number(group_id), id);
      logActivity(db, item.board_id, id, req.user!.id, 'moved_to_group', { group: g.name });
    }
    if (typeof position === 'number') db.prepare('UPDATE items SET position = ? WHERE id = ?').run(position, id);
    // row drag: put the item at "index" among its group's rows
    if (typeof req.body?.index === 'number' && !item.parent_id) {
      const gid = (db.prepare('SELECT group_id FROM items WHERE id = ?').get(id) as { group_id: number }).group_id;
      const ids = (db.prepare('SELECT id FROM items WHERE group_id = ? AND parent_id IS NULL AND archived = 0 AND id != ? ORDER BY position, id').all(gid, id) as { id: number }[]).map(r => r.id);
      ids.splice(Math.max(0, Math.min(ids.length, req.body.index)), 0, id);
      ids.forEach((x, i) => db.prepare('UPDATE items SET position = ? WHERE id = ?').run(i, x));
    }
    if (req.body?.archived === true) {
      db.prepare("UPDATE items SET archived = 1, updated_at = datetime('now') WHERE id = ? OR parent_id = ?").run(id, id);
      logActivity(db, item.board_id, id, req.user!.id, 'archived', { name: item.name });
    }
    res.json({ ok: true, tree_changed: !!createdBoard, created_board: createdBoard, undo: moving ? undoCommit(db, ub, req.user!.id) : undefined });
  });

  r.delete('/items/:id', (req, res) => {
    const id = Number(req.params.id);
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as any;
    if (!item) return res.status(404).json({ error: 'not found' });
    if (!needOwn(req, res, item.board_id, item.created_by)) return;
    db.prepare('DELETE FROM items WHERE id = ?').run(id);
    logActivity(db, item.board_id, null, req.user!.id, 'item_deleted', { name: item.name });
    res.json({ ok: true });
  });

  r.put('/items/:id/values/:col', (req, res, next) => { void putValue(req, res).catch(next); });
  async function putValue(req: Request, res: Response) {
    const id = Number(req.params.id), colId = Number(req.params.col);
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as any;
    const col = db.prepare('SELECT * FROM columns WHERE id = ?').get(colId) as any;
    if (!item || !col || col.board_id !== item.board_id) return res.status(404).json({ error: 'not found' });
    if (!needOwn(req, res, item.board_id, item.created_by)) return;
    if (['formula', 'mirror', 'button', 'creation_log', 'last_updated', 'item_id', 'progress'].includes(col.type)) return res.status(400).json({ error: 'this column is calculated' });
    const ub = undoBegin(db, id);
    let v: any;
    try { v = normaliseValue(col.type, JSON.parse(col.settings), req.body?.value); } catch (e: any) { return res.status(400).json({ error: e.message }); }
    if (v && (col.type === 'board_relation' || col.type === 'dependency')) {
      const p = relProblem(req, col, id, v);
      if (p) return res.status(p.status).json({ error: p.error });
    }
    const old = db.prepare('SELECT value FROM item_values WHERE item_id = ? AND column_id = ?').get(id, colId) as { value: string } | undefined;
    if (v === null) db.prepare('DELETE FROM item_values WHERE item_id = ? AND column_id = ?').run(id, colId);
    else if (!writeCell(db, req.user!.id, id, colId, v)) return res.status(404).json({ error: 'not found' });
    db.prepare("UPDATE items SET updated_at = datetime('now') WHERE id = ?").run(id);
    logActivity(db, item.board_id, id, req.user!.id, 'value_changed', { column: col.title, from: old ? JSON.parse(old.value) : null, to: v });
    if (col.type === 'people' && Array.isArray(v)) {
      const before: number[] = old ? JSON.parse(old.value) : [];
      for (const uid of v.filter((x: number) => !before.includes(x)))
        notify(db, { to: uid, from: req.user!.id, kind: 'assigned', boardId: item.board_id, itemId: id, text: `${req.user!.name} assigned you to "${item.name}"` });
    }
    projectSync(db, id, req.user!.id);
    let automation;
    {
      const label = col.type === 'status' ? (v === null ? null : JSON.parse(col.settings).labels.find((l: any) => l.id === v)?.label ?? null) : null;
      automation = onValueChange(db, item.board_id, id, col.title, label, req.user!.id);
    }
    // All Payments: Gross Payment (USD) -> Net Payment (EUR) at the ECB rate of the payment date, rounded down.
    let reload: boolean | 'no_rate' = false;
    const bk = (db.prepare('SELECT key FROM boards WHERE id = ?').get(item.board_id) as { key: string | null }).key;
    if (bk === 'allpay' && (col.title === 'Gross Payment (USD)' || col.title === 'Date')) reload = await convertUsd(id, item.board_id, req.user!.id);
    res.json({ ok: true, undo: automation?.done?.length ? undoCommit(db, ub, req.user!.id) : undefined, value: v, automation, reload: !!reload || col.type === 'board_relation' || col.type === 'dependency', fx_error: reload === 'no_rate' ? 'Could not get the ECB rate right now, so Net Payment (EUR) is empty. Change the amount again in a minute.' : undefined });
  }

  async function convertUsd(itemId: number, boardId: number, userId: number): Promise<boolean | 'no_rate'> {
    const C = (t: string) => db.prepare('SELECT id FROM columns WHERE board_id = ? AND title = ?').get(boardId, t) as { id: number } | undefined;
    const gross = C('Gross Payment (USD)'), net = C('Net Payment (EUR)'), dc = C('Date');
    if (!gross || !net) return false;
    const g = db.prepare('SELECT value FROM item_values WHERE item_id = ? AND column_id = ?').get(itemId, gross.id) as { value: string } | undefined;
    if (!g) return false;
    const d = dc && db.prepare('SELECT value FROM item_values WHERE item_id = ? AND column_id = ?').get(itemId, dc.id) as { value: string } | undefined;
    const td = localDay();
    const day = d ? JSON.parse(d.value) : td;
    const r = await usdRate(db, day > td ? td : day);
    if (!r) return 'no_rate';
    const eur = usdToEur(Number(JSON.parse(g.value)), r.rate);
    writeCell(db, userId, itemId, net.id, eur);
    logActivity(db, boardId, itemId, userId, 'automation', { rule: `USD to EUR at the ECB rate of ${r.date} (${r.rate}), rounded down`, to: eur });
    return true;
  }

  // "Done" in a calendar entry sets the status to Done (if the board has one) and moves the item to the archive.
  r.post('/items/:id/done', (req, res) => {
    const id = Number(req.params.id);
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as any;
    if (!item) return res.status(404).json({ error: 'not found' });
    if (!need(req, res, item.board_id, 'edit')) return;
    const st = db.prepare("SELECT id, settings FROM columns WHERE board_id = ? AND type = 'status' AND is_subitem = 0 ORDER BY position LIMIT 1").get(item.board_id) as { id: number; settings: string } | undefined;
    const done = st && JSON.parse(st.settings).labels?.find((l: any) => l.label === 'Done');
    if (st && done) writeCell(db, req.user!.id, id, st.id, done.id);
    db.prepare("UPDATE items SET archived = 1, updated_at = datetime('now') WHERE id = ?").run(id);
    logActivity(db, item.board_id, id, req.user!.id, 'done_archived', {});
    res.json({ ok: true });
  });

  // next version of a project stage + a Client Review, placed under the stage's last row
  r.post('/items/:id/version', (req, res) => {
    const it = db.prepare('SELECT * FROM items WHERE id = ?').get(Number(req.params.id)) as any;
    if (!it || it.parent_id) return res.status(404).json({ error: 'not found' });
    if (!need(req, res, it.board_id, 'edit')) return;
    const base = String(it.name).replace(/\s+V\d+\s*$/i, '').trim();
    const rows = db.prepare('SELECT id, name, position FROM items WHERE group_id = ? AND parent_id IS NULL AND archived = 0 ORDER BY position, id').all(it.group_id) as { id: number; name: string; position: number }[];
    const sameStage = (n: string) => n.replace(/\s+V\d+\s*$/i, '').trim().toLowerCase() === base.toLowerCase();
    let k = rows.findIndex(r => r.id === it.id), v = 1;
    for (const r of rows) { const m = /\s+V(\d+)\s*$/i.exec(r.name); if (sameStage(r.name)) v = Math.max(v, m ? Number(m[1]) : 1); }
    // the stage's rows: the stage, its versions and their Client Reviews
    while (k + 1 < rows.length && (/client review/i.test(rows[k + 1].name) || sameStage(rows[k + 1].name))) k++;
    // the new version goes BELOW the stage's Client Review, even when other non-stage rows sit between them
    if (!/client review/i.test(rows[k].name)) {
      const notStage = (n: string) => /client review|confirmation|^project name$|presentation|license|source files/i.test(n);
      for (let j = k + 1; j < rows.length && notStage(rows[j].name); j++) if (/client review/i.test(rows[j].name)) { k = j; break; }
    }
    const name = `${base} V${v + 1}`;
    const ordered = rows.map(r => r.id);
    const ins = (n: string) => Number(db.prepare('INSERT INTO items (board_id, group_id, name, position, created_by) VALUES (?, ?, ?, 0, ?)').run(it.board_id, it.group_id, n, req.user!.id).lastInsertRowid);
    const a = ins(name), b = ins('Client Review and Adjustments');
    ordered.splice(k + 1, 0, a, b);
    ordered.forEach((id, i) => db.prepare('UPDATE items SET position = ? WHERE id = ?').run(i, id));
    // same defaults as a new row: Show in Gantt, owner
    for (const nid of [a, b]) {
      for (const c of db.prepare("SELECT id, settings FROM columns WHERE board_id = ? AND type = 'checkbox' AND is_subitem = 0").all(it.board_id) as { id: number; settings: string }[])
        if (JSON.parse(c.settings).default) writeCell(db, req.user!.id, nid, c.id, true, 'keep');
      onCreate(db, it.board_id, nid, req.user!.id);
    }
    logActivity(db, it.board_id, a, req.user!.id, 'created', { name, version_of: base });
    res.json({ ids: [a, b], name });
  });

  r.post('/undo/:tok', (req, res) => {
    const r0 = undoRun(db, String(req.params.tok), req.user!.id);
    if (!r0) return res.status(410).json({ error: 'Too late to undo' });
    logActivity(db, r0.board_id, r0.id, req.user!.id, 'undo', { name: r0.name });
    res.json({ ok: true, board_id: r0.board_id });
  });

  r.post('/items/:id/button/:col', (req, res) => {
    const id = Number(req.params.id), colId = Number(req.params.col);
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as any;
    const col = db.prepare('SELECT * FROM columns WHERE id = ?').get(colId) as any;
    if (!item || !col || col.board_id !== item.board_id || col.type !== 'button') return res.status(404).json({ error: 'not found' });
    if (!need(req, res, item.board_id, 'edit')) return;
    const ub = undoBegin(db, id);
    const out = onButton(db, item.board_id, id, col.title, req.user!.id);
    if (!out.done.length) return res.status(400).json({ error: 'This button has no active automation' });
    res.json({ ...out, undo: undoCommit(db, ub, req.user!.id) });
  });

  r.get('/items/:id/activity', (req, res) => {
    const id = Number(req.params.id);
    const item = db.prepare('SELECT board_id FROM items WHERE id = ?').get(id) as { board_id: number } | undefined;
    if (!item) return res.status(404).json({ error: 'not found' });
    if (!need(req, res, item.board_id, 'view')) return;
    res.json({ activity: db.prepare(`SELECT a.id, a.action, a.detail, a.created_at, u.name AS user_name FROM activity a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.item_id = ? ORDER BY a.id DESC`).all(id).map((a: any) => ({ ...a, detail: JSON.parse(a.detail) })) });
  });

  return r;
}

/** Views and automations refer to columns by title: keep them in step on rename. */
function renameColumnRefs(db: DB, boardId: number, from: string, to: string) {
  const b = db.prepare('SELECT views, automations FROM boards WHERE id = ?').get(boardId) as { views: string; automations: string };
  const views = JSON.parse(b.views).map((v: any) => (v.col === from ? { ...v, col: to } : v));
  const autos = JSON.parse(b.automations).map((a: any) => (a.col === from ? { ...a, col: to } : a));
  db.prepare('UPDATE boards SET views = ?, automations = ? WHERE id = ?').run(JSON.stringify(views), JSON.stringify(autos), boardId);
}

/** "Change column type": convert values that can be carried over, drop the rest. */
export function changeColumnType(db: DB, colId: number, to: string, userId: number) {
  const col = db.prepare('SELECT * FROM columns WHERE id = ?').get(colId) as any;
  if (col.type === to) return;
  const from = col.type, oldSettings = JSON.parse(col.settings);
  let settings: any = defaultSettings(to);
  const vals = db.prepare('SELECT item_id, value FROM item_values WHERE column_id = ?').all(colId) as { item_id: number; value: string }[];
  const asText = (v: any): string | null => {
    if (v == null) return null;
    if (from === 'status') return oldSettings.labels?.find((l: any) => l.id === v)?.label ?? null;
    if (from === 'dropdown') return (v as number[]).map(i => oldSettings.options?.find((o: any) => o.id === i)?.label).filter(Boolean).join(', ') || null;
    if (from === 'link') return v.url;
    if (from === 'timeline') return `${v.from} - ${v.to}`;
    if (from === 'checkbox') return v ? 'v' : null;
    if (typeof v === 'object') return null;
    return String(v);
  };
  const labels = new Map<string, number>();
  if (to === 'status' || to === 'dropdown') {
    for (const r of vals) for (const t of (asText(JSON.parse(r.value)) ?? '').split(', ').filter(Boolean)) if (!labels.has(t)) labels.set(t, labels.size);
    if (to === 'status') settings = { labels: labels.size ? [...labels].map(([label, id]) => ({ id, label, color: GROUP_COLORS[id % GROUP_COLORS.length] })) : defaultSettings('status').labels };
    else settings = { options: [...labels].map(([label, id]) => ({ id, label })) };
  }
  db.exec('SAVEPOINT column_type');
  try {
    // the old values go first: as cells of the new type they would already count as places where a file is attached
    db.prepare('DELETE FROM item_values WHERE column_id = ?').run(colId);
    db.prepare('UPDATE columns SET type = ?, settings = ? WHERE id = ?').run(to, JSON.stringify(settings), colId);
    for (const r of vals) {
      const t = asText(JSON.parse(r.value));
      let nv: any = null;
      if (t != null) {
        if (to === 'text' || to === 'long_text' || to === 'email') nv = t;
        else if (to === 'numbers') { const n = parseFloat(t.replace(/[^0-9.\-]/g, '')); nv = Number.isFinite(n) ? n : null; }
        else if (to === 'status') nv = labels.get(t) ?? null;
        else if (to === 'dropdown') nv = t.split(', ').map(x => labels.get(x)).filter(x => x != null);
        else if (to === 'date') nv = /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null;
        else if (to === 'link') nv = /^https?:/.test(t) ? { url: t, text: '' } : null;
        else if (to === 'checkbox') nv = true;
      }
      if (nv != null && !(Array.isArray(nv) && !nv.length)) writeCell(db, userId, r.item_id, colId, nv);
    }
  } catch (e) { db.exec('ROLLBACK TO column_type'); throw e; } finally { db.exec('RELEASE column_type'); }
}

// Undo for moves and automations. Before the action the item (with its subitems and values) is
// snapshotted; the items an automation creates are remembered. Undo puts everything back. Kept 10 minutes.
type Snap = { row: any; values: { column_id: number; value: string; type?: string }[] };
// Undo must survive a server restart and bring back deleted items, so the snapshot (whole rows) lives in the DB
const undoTable = (db: DB) => db.exec('CREATE TABLE IF NOT EXISTS undo_log (tok TEXT PRIMARY KEY, at INTEGER NOT NULL, user_id INTEGER NOT NULL, data TEXT NOT NULL)');
export function undoBegin(db: DB, itemId: number) {
  const ids = [itemId, ...(db.prepare('SELECT id FROM items WHERE parent_id = ?').all(itemId) as { id: number }[]).map(r => r.id)];
  const snaps = ids.map(id => ({ row: db.prepare('SELECT * FROM items WHERE id = ?').get(id), values: db.prepare('SELECT v.column_id, v.value, c.type FROM item_values v JOIN columns c ON c.id = v.column_id WHERE v.item_id = ?').all(id) as any[] }));
  const maxId = (db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM items').get() as { m: number }).m;
  return { snaps, maxId };
}
export function undoCommit(db: DB, b: { snaps: Snap[]; maxId: number }, user: number) {
  undoTable(db);
  const created = (db.prepare('SELECT id FROM items WHERE id > ?').all(b.maxId) as { id: number }[]).map(r => r.id);
  const tok = crypto.randomUUID();
  const now = Date.now();
  db.prepare('DELETE FROM undo_log WHERE at < ?').run(now - 600_000);
  db.prepare('INSERT INTO undo_log (tok, at, user_id, data) VALUES (?, ?, ?, ?)').run(tok, now, user, JSON.stringify({ snaps: b.snaps, created }));
  return tok;
}
function undoRun(db: DB, tok: string, user: number) {
  undoTable(db);
  const rec = db.prepare('SELECT user_id, at, data FROM undo_log WHERE tok = ?').get(tok) as { user_id: number; at: number; data: string } | undefined;
  if (!rec || rec.user_id !== user || Date.now() - rec.at > 600_000) return null;
  db.prepare('DELETE FROM undo_log WHERE tok = ?').run(tok);
  const u = JSON.parse(rec.data) as { snaps: Snap[]; created: number[] };
  for (const id of u.created) db.prepare('DELETE FROM items WHERE id = ?').run(id);
  for (const s of u.snaps) {
    if (!s.row) continue;
    const r = s.row;
    if (db.prepare('SELECT 1 FROM items WHERE id = ?').get(r.id)) {
      db.prepare("UPDATE items SET board_id = ?, group_id = ?, position = ?, archived = ?, name = ?, updated_at = datetime('now') WHERE id = ?").run(r.board_id, r.group_id, r.position, r.archived, r.name, r.id);
    } else {
      // deleted by an automation ("No Follow up" deletes the item): put the row back with its id
      if (!db.prepare('SELECT 1 FROM boards WHERE id = ?').get(r.board_id)) continue;
      if (r.group_id && !db.prepare('SELECT 1 FROM groups WHERE id = ?').get(r.group_id)) r.group_id = null;
      const keys = Object.keys(r);
      db.prepare(`INSERT INTO items (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map(k => r[k]));
    }
    db.prepare('DELETE FROM item_values WHERE item_id = ?').run(r.id);
    // a column that has another type by now does not get its old value back
    for (const v of s.values) if (db.prepare('SELECT 1 FROM columns WHERE id = ? AND type = ?').get(v.column_id, v.type ?? '')) carryCell(db, r.id, v.column_id, v.value, v.type, 'keep');
  }
  return u.snaps[0]?.row as { id: number; board_id: number; name: string } | undefined;
}

const OWNERS = ['Task owner', 'Owner', 'Person', 'People'];
/** Which column of the target board receives which column of the source, for moves and copies. Columns match by title + type, then similar titles
 *  ("Follow up" -> "Follow up date", "Project name" -> "Project"), owner -> owner (any people column), date <-> date / timeline
 *  (in order), status -> status and dropdown -> dropdown by shared labels; labels are matched by text (added when missing). */
export function colMap(db: DB, from: number, to: number) {
  const fromCols = db.prepare('SELECT id, title, type, settings, is_subitem FROM columns WHERE board_id = ? ORDER BY position, id').all(from) as any[];
  const toCols = db.prepare('SELECT id, title, type, settings, is_subitem FROM columns WHERE board_id = ? ORDER BY position, id').all(to) as any[];
  const map = new Map<number, any>(), used = new Set<number>();
  const take = (c: any, t: any) => { if (t && !used.has(t.id)) { map.set(c.id, t); used.add(t.id); } };
  const CALC = ['formula', 'button', 'creation_log', 'last_updated', 'item_id', 'mirror', 'progress', 'board_relation', 'dependency'];
  const src = fromCols.filter(c => !CALC.includes(c.type)), dst = (x: any) => !CALC.includes(x.type);
  for (const c of src) take(c, toCols.find(x => dst(x) && x.title === c.title && x.type === c.type && x.is_subitem === c.is_subitem));
  const free = (f: (x: any) => boolean) => toCols.find(x => dst(x) && !used.has(x.id) && f(x));
  const norm = (t: string) => t.toLowerCase().replace(/\s+date$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const NAMEISH = ['project', 'project name', 'company name', 'company', 'client', 'client name'];
  for (const c of src.filter(c => !map.has(c.id))) take(c, free(x => x.type === c.type && x.is_subitem === c.is_subitem && norm(x.title) === norm(c.title)));
  for (const c of src.filter(c => !map.has(c.id) && c.type === 'text' && NAMEISH.includes(norm(c.title))))
    take(c, free(x => x.type === 'text' && x.is_subitem === c.is_subitem && NAMEISH.includes(norm(x.title))));
  const labs = (c: any) => { const st = JSON.parse(c.settings || '{}'); return new Set(((st.labels ?? st.options ?? []) as any[]).map(l => String(l.label).toLowerCase())); };
  const overlap = (a: any, b: any) => { const B = labs(b); return [...labs(a)].some(l => l && B.has(l)); };
  for (const c of src.filter(c => !map.has(c.id))) {
    const sub = (x: any) => x.is_subitem === c.is_subitem;
    if (c.type === 'people') take(c, free(x => x.type === 'people' && sub(x) && OWNERS.includes(x.title)) ?? (OWNERS.includes(c.title) ? free(x => x.type === 'people' && sub(x)) : undefined));
    else if (c.type === 'date' || c.type === 'timeline') take(c, free(x => x.type === c.type && sub(x)) ?? free(x => (x.type === 'date' || x.type === 'timeline') && sub(x)));
    else if (c.type === 'status') take(c, free(x => x.type === 'status' && sub(x) && overlap(c, x)) ?? free(x => x.type === 'status' && sub(x) && (['Status', 'Stage'].includes(x.title) || src.filter(y => y.type === 'status').length === 1)));
    else if (c.type === 'dropdown') take(c, free(x => x.type === 'dropdown' && sub(x) && overlap(c, x)));
  }
  const labelOf = (c: any, id: number) => { const st = JSON.parse(c.settings || '{}'); return (st.labels ?? st.options ?? []).find((l: any) => l.id === id); };
  const idIn = (t: any, l: any, add = true) => {
    const st = JSON.parse(t.settings || '{}'), key = t.type === 'status' ? 'labels' : 'options';
    const list: any[] = st[key] ?? [];
    let hit = list.find(x => String(x.label).toLowerCase() === String(l.label).toLowerCase());
    if (!hit && !add) return null;
    if (!hit) { hit = { ...l, id: Math.max(-1, ...list.map(x => x.id)) + 1 }; st[key] = [...list, hit]; t.settings = JSON.stringify(st); db.prepare('UPDATE columns SET settings = ? WHERE id = ?').run(t.settings, t.id); }
    return hit.id;
  };
  /** the target column, its value and the type it came from, or null when it cannot be carried */
  const conv = (fcId: number, value: string, add = true): [number, string, string] | null => {
    const t = map.get(fcId), fc = fromCols.find(c => c.id === fcId);
    if (!t || !fc) return null;
    let raw = JSON.parse(value);
    if (fc.type === 'status' || fc.type === 'dropdown') {
      const one = (id: number) => { const l = labelOf(fc, id); return l ? idIn(t, l, add) : null; };
      raw = Array.isArray(raw) ? raw.map(one).filter((x: any) => x != null) : one(raw);
      if (raw == null || (Array.isArray(raw) && !raw.length)) return null;
      if (t.type === 'status' && Array.isArray(raw)) raw = raw[0];
      if (t.type === 'dropdown' && !Array.isArray(raw)) raw = [raw];
    }
    if (fc.type === 'timeline' && t.type === 'date') raw = raw?.from ?? null;
    if (fc.type === 'date' && t.type === 'timeline') raw = raw ? { from: raw, to: raw } : null;
    return raw == null ? null : [t.id, JSON.stringify(raw), fc.type];
  };
  return { map, fromCols, toCols, conv };
}

/** Copy an item's values onto a new item on another board (create-item automations). */
export function copyValues(db: DB, fromItem: number, fromBoard: number, toItem: number, toBoard: number) {
  const { conv } = colMap(db, fromBoard, toBoard);
  for (const v of db.prepare('SELECT column_id, value FROM item_values WHERE item_id = ?').all(fromItem) as { column_id: number; value: string }[]) {
    const out = conv(v.column_id, v.value, false); // a copy never adds labels to the other board
    if (out) carryCell(db, toItem, out[0], out[1], out[2], 'keep');
  }
}

/** Move an item (and its subitems) to another board, with its values. */
export function moveItemToBoard(db: DB, itemId: number, from: number, to: number, groupId: number) {
  const { conv } = colMap(db, from, to);
  const ids = [itemId, ...(db.prepare('SELECT id FROM items WHERE parent_id = ?').all(itemId) as { id: number }[]).map(r => r.id)];
  for (const iid of ids) {
    const vals = db.prepare('SELECT column_id, value FROM item_values WHERE item_id = ?').all(iid) as { column_id: number; value: string }[];
    db.prepare('DELETE FROM item_values WHERE item_id = ?').run(iid);
    for (const v of vals) {
      const out = conv(v.column_id, v.value);
      if (out) carryCell(db, iid, out[0], out[1], out[2]);
    }
    db.prepare('UPDATE items SET board_id = ? WHERE id = ?').run(to, iid);
  }
  db.prepare("UPDATE items SET group_id = ?, updated_at = datetime('now') WHERE id = ?").run(groupId, itemId);
}
