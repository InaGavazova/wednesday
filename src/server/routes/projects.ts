import { carryCell } from '../values.js';
import { Router } from 'express';
import type { DB } from '../db.js';
import { requireUser } from '../auth.js';
import { atLeast, boardLevel, workspaceLevel } from '../perms.js';
import { projectFolderChoices, createProject } from '../projects.js';
import { TEMPLATES } from '../structure.js';
import { logActivity } from './board-engine.js';

/** Copy a board with its groups, columns, items, values, views and rules. */
export function copyBoard(db: DB, src: any, o: { name: string; kind: 'board' | 'template'; folder_id: number | null; userId: number }) {
  let pos = (db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM boards WHERE workspace_id = ? AND folder_id IS ?').get(src.workspace_id, o.folder_id) as { p: number }).p;
  // a board created from a template goes to the TOP of its folder
  if (src.kind === 'template' && o.kind === 'board') { db.prepare('UPDATE boards SET position = position + 1 WHERE workspace_id = ? AND folder_id IS ?').run(src.workspace_id, o.folder_id); pos = 0; }
  const meta = JSON.parse(src.meta || '{}');
  delete meta.project; delete meta.share; delete meta.pin;
  const id = Number(db.prepare('INSERT INTO boards (workspace_id, folder_id, name, position, description, term, views, automations, meta, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(src.workspace_id, o.folder_id, o.name, pos, src.description, src.term, src.views, src.automations, JSON.stringify({ ...meta, from_template: src.id }), o.kind).lastInsertRowid);
  db.prepare('UPDATE boards SET created_by = ? WHERE id = ?').run(o.userId, id);
  const colMap = new Map<number, number>(), grpMap = new Map<number, number>(), itemMap = new Map<number, number>();
  for (const c of db.prepare('SELECT * FROM columns WHERE board_id = ? ORDER BY position').all(src.id) as any[])
    colMap.set(c.id, Number(db.prepare('INSERT INTO columns (board_id, title, type, settings, position, width, is_subitem) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, c.title, c.type, c.settings, c.position, c.width, c.is_subitem).lastInsertRowid));
  for (const g of db.prepare('SELECT * FROM groups WHERE board_id = ? ORDER BY position').all(src.id) as any[])
    grpMap.set(g.id, Number(db.prepare('INSERT INTO groups (board_id, name, color, position) VALUES (?, ?, ?, ?)').run(id, g.name, g.color, g.position).lastInsertRowid));
  const items = db.prepare('SELECT * FROM items WHERE board_id = ? AND archived = 0 ORDER BY parent_id IS NOT NULL, position').all(src.id) as any[];
  for (const it of items) {
    const nid = Number(db.prepare('INSERT INTO items (board_id, group_id, parent_id, name, position, created_by) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, it.group_id ? grpMap.get(it.group_id) ?? null : null, it.parent_id ? itemMap.get(it.parent_id) ?? null : null, it.name, it.position, o.userId).lastInsertRowid);
    itemMap.set(it.id, nid);
    for (const v of db.prepare('SELECT v.column_id, v.value, c.type FROM item_values v JOIN columns c ON c.id = v.column_id WHERE v.item_id = ?').all(it.id) as any[])
      if (colMap.has(v.column_id)) carryCell(db, nid, colMap.get(v.column_id)!, v.value, v.type);
  }
  return id;
}

export function projectRoutes(db: DB) {
  const r = Router();
  r.use(requireUser());

  r.get('/projects/folders', (_req, res) => res.json({ folders: projectFolderChoices(db), templates: Object.entries(TEMPLATES).map(([key, t]) => ({ key, name: t.n })) }));

  // Projects > "+ Create project": template + name + folder.
  r.post('/projects', (req, res) => {
    const ws = db.prepare("SELECT id FROM workspaces WHERE key = 'projects'").get() as { id: number };
    if (!atLeast(workspaceLevel(db, req.user!, ws.id), 'edit')) return res.status(403).json({ error: 'no edit right on Projects' });
    const name = String(req.body?.name ?? '').trim();
    if (!name) return res.status(400).json({ error: 'Give the project a name first' });
    const tpl = String(req.body?.tpl ?? 'project');
    if (!TEMPLATES[tpl]) return res.status(400).json({ error: 'unknown template' });
    const id = createProject(db, { name, tpl, folder: req.body?.folder ? String(req.body.folder) : undefined, userId: req.user!.id });
    res.json({ id });
  });

  // "Create from template": copy a template board (groups, columns, items, values, views, rules) into a new board.
  r.post('/boards/:id/duplicate', (req, res) => {
    const src = db.prepare('SELECT * FROM boards WHERE id = ?').get(Number(req.params.id)) as any;
    if (!src || (src.kind !== 'board' && src.kind !== 'template')) return res.status(404).json({ error: 'not found' });
    if (!atLeast(boardLevel(db, req.user!, src.id), 'view') || !atLeast(workspaceLevel(db, req.user!, src.workspace_id), 'edit')) return res.status(403).json({ error: 'no edit right' });
    const name = String(req.body?.name ?? '').trim();
    if (!name) return res.status(400).json({ error: 'Give the board a name first' });
    // a saved template lands at the top level of its workspace; a template board next to itself
    const id = copyBoard(db, src, { name, kind: 'board', folder_id: src.kind === 'template' ? null : src.folder_id, userId: req.user!.id });
    logActivity(db, id, null, req.user!.id, 'board_created_from_template', { template: src.name });
    res.json({ id });
  });

  // every board's ⋯ menu has "Save as template"; it shows under "Create from template" of that workspace.
  r.post('/boards/:id/template', (req, res) => {
    const src = db.prepare('SELECT * FROM boards WHERE id = ?').get(Number(req.params.id)) as any;
    if (!src || src.kind !== 'board') return res.status(404).json({ error: 'not found' });
    if (!atLeast(boardLevel(db, req.user!, src.id), 'edit')) return res.status(403).json({ error: 'no edit right' });
    const name = String(req.body?.name ?? '').trim();
    if (!name) return res.status(400).json({ error: 'Give the template a name first' });
    const id = copyBoard(db, src, { name, kind: 'template', folder_id: null, userId: req.user!.id });
    res.json({ id });
  });

  // Admin Templates page: every template, delete, move between workspaces.
  r.get('/templates', (req, res) => {
    if (req.user!.role !== 'admin') return res.status(403).json({ error: 'admin only' });
    res.json({ templates: db.prepare(`SELECT b.id, b.name, b.kind, b.workspace_id, w.name AS workspace, (SELECT COUNT(*) FROM items i WHERE i.board_id = b.id) AS items
      FROM boards b JOIN workspaces w ON w.id = b.workspace_id WHERE b.archived = 0 AND (b.kind = 'template' OR (b.kind = 'board' AND b.name LIKE '%template%' AND w.key = 'marketing')) ORDER BY w.position, b.name`).all() });
  });
  r.patch('/templates/:id', (req, res) => {
    if (req.user!.role !== 'admin') return res.status(403).json({ error: 'admin only' });
    const id = Number(req.params.id), ws = Number(req.body?.workspace_id);
    if (!db.prepare('SELECT 1 FROM workspaces WHERE id = ?').get(ws)) return res.status(400).json({ error: 'bad workspace' });
    const b = db.prepare('SELECT kind FROM boards WHERE id = ?').get(id) as { kind: string } | undefined;
    if (!b) return res.status(404).json({ error: 'not found' });
    db.prepare("UPDATE boards SET workspace_id = ?, folder_id = NULL, kind = 'template' WHERE id = ?").run(ws, id);
    res.json({ ok: true });
  });

  return r;
}
