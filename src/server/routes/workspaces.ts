import { localDay } from '../day.js';
import { REGISTER, projectSync } from '../projects.js';
import { cleanFilters, cleanMeta } from '../clean.js';
import { runTimed } from '../automations.js';
import { Router } from 'express';
import type { DB } from '../db.js';
import { requireUser } from '../auth.js';
import { setupNewBoard } from './board-engine.js';
import { atLeast, boardLevel, visibleWorkspaceIds, workspaceLevel } from '../perms.js';

type Ws = { id: number; key: string; name: string; emoji: string; color: string; position: number };
type Board = { id: number; workspace_id: number; folder_id: number | null; key: string | null; kind: string; name: string; position: number; archived: number };

export function workspaceRoutes(db: DB) {
  const r = Router();
  r.use(requireUser());

  // Workspace tree: only what the user may see; boards filtered per board right.
  r.get('/workspaces', (req, res) => {
    const u = req.user!;
    const visible = visibleWorkspaceIds(db, u);
    const wss = (db.prepare('SELECT * FROM workspaces ORDER BY position').all() as Ws[]).filter(w => visible.has(w.id));
    const boards = db.prepare('SELECT id, workspace_id, folder_id, key, kind, name, position, archived FROM boards WHERE archived = 0 ORDER BY position, id').all() as Board[];
    const folders = db.prepare('SELECT id, workspace_id, name, position FROM folders ORDER BY position, id').all() as { id: number; workspace_id: number }[];
    res.json({
      workspaces: wss.map(w => ({
        ...w,
        level: workspaceLevel(db, u, w.id),
        ...(u.role === 'admin' ? { privacy: (db.prepare("SELECT COUNT(*) AS n FROM users u WHERE u.active = 1 AND u.role != 'admin' AND COALESCE(u.kind, 'person') != 'agent' AND NOT EXISTS (SELECT 1 FROM permissions p WHERE p.user_id = u.id AND p.workspace_id = ? AND p.board_id IS NULL)").get(w.id) as { n: number }).n === 0 ? 'open' : 'closed' } : {}),
        folders: folders.filter(f => f.workspace_id === w.id),
        // saved templates are not boards in the sidebar; they show under "Create from template"
        templates: boards.filter(b => b.workspace_id === w.id && b.kind === 'template').map(b => ({ id: b.id, name: b.name })),
        boards: boards.filter(b => b.workspace_id === w.id && b.kind !== 'template')
          .map(b => ({ ...b, level: boardLevel(db, u, b.id) }))
          .filter(b => b.level !== 'none'),
      })),
    });
  });

  // Project Register "Create a new month": a view with that month's rows, pinned and leftmost
  r.post('/boards/:id/new-month', (req, res) => {
    const id = Number(req.params.id);
    const b = db.prepare('SELECT id, key, views, meta FROM boards WHERE id = ?').get(id) as { id: number; key: string | null; views: string; meta: string } | undefined;
    if (!b || b.key !== REGISTER) return res.status(404).json({ error: 'not the Project Register' });
    if (!atLeast(boardLevel(db, req.user!, id), 'edit')) return res.status(403).json({ error: 'no edit right' });
    const month = /^\d{4}-\d{2}$/.test(String(req.body?.month)) ? String(req.body.month) : localDay().slice(0, 7);
    const MF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const views = JSON.parse(b.views) as any[];
    const old = views.find(v => v.month === month);
    const label = `${MF[+month.slice(5, 7) - 1]}${month.startsWith(String(new Date().getFullYear())) ? '' : ' ' + month.slice(0, 4)}`;
    const nv = old ?? { n: label, t: 'table', month, col: 'Date' };
    const next = [nv, ...views.filter(v => v !== old)];
    db.prepare('UPDATE boards SET views = ?, meta = ? WHERE id = ?').run(JSON.stringify(next), JSON.stringify({ ...JSON.parse(b.meta || '{}'), pin: nv.n }), id);
    res.json({ view: nv.n, created: !old });
  });

  r.get('/archived-boards', (req, res) => {
    // archived projects as cards (name, client, project folder); Restore keeps workspace + folder
    const rows = db.prepare('SELECT b.id, b.name, b.meta, w.name AS workspace, f.name AS folder FROM boards b JOIN workspaces w ON w.id = b.workspace_id LEFT JOIN folders f ON f.id = b.folder_id WHERE b.archived = 1 ORDER BY b.name').all() as any[];
    res.json({ boards: rows.filter(b => boardLevel(db, req.user!, b.id) !== 'none').map(b => { const p = JSON.parse(b.meta || '{}').project ?? {}; return { id: b.id, name: b.name, workspace: b.workspace, folder: b.folder, folder_link: p.folder ?? '', brief: p.brief ?? '' }; }) });
  });

  r.get('/automations', (req, res) => {
    if (req.user!.role !== 'admin') return res.status(403).json({ error: 'admin only' });
    const rows = db.prepare("SELECT id, name, automations FROM boards WHERE kind = 'board' AND archived = 0 ORDER BY workspace_id, position").all() as any[];
    res.json({ boards: rows.map(b => ({ ...b, automations: JSON.parse(b.automations) })) });
  });

  // drag boards in the sidebar to reorder them and to move them into a folder (same workspace).
  r.post('/boards/:id/move', (req, res) => {
    const id = Number(req.params.id);
    const b = db.prepare('SELECT id, workspace_id, folder_id FROM boards WHERE id = ?').get(id) as { id: number; workspace_id: number; folder_id: number | null } | undefined;
    if (!b) return res.status(404).json({ error: 'not found' });
    if (!atLeast(boardLevel(db, req.user!, id), 'edit')) return res.status(403).json({ error: 'no edit right' });
    const folder = req.body?.folder_id == null ? null : Number(req.body.folder_id);
    if (folder != null && !db.prepare('SELECT 1 FROM folders WHERE id = ? AND workspace_id = ?').get(folder, b.workspace_id)) return res.status(400).json({ error: 'bad folder' });
    const before = req.body?.before ? Number(req.body.before) : null;
    const list = (db.prepare('SELECT id FROM boards WHERE workspace_id = ? AND folder_id IS ? AND id != ? ORDER BY position, id').all(b.workspace_id, folder, id) as { id: number }[]).map(x => x.id);
    const at = before != null && list.includes(before) ? list.indexOf(before) : list.length;
    list.splice(at, 0, id);
    db.prepare('UPDATE boards SET folder_id = ? WHERE id = ?').run(folder, id);
    list.forEach((bid, i) => db.prepare('UPDATE boards SET position = ? WHERE id = ?').run(i, bid));
    res.json({ ok: true });
  });

  // Run the time-based rules now (they also run every hour). Optional date for checks.
  r.post('/automations/run', (req, res) => {
    if (req.user!.role !== 'admin') return res.status(403).json({ error: 'admin only' });
    const d = typeof req.body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.date) ? new Date(req.body.date + 'T09:00:00') : new Date();
    res.json({ done: runTimed(db, d) });
  });

  r.post('/boards', (req, res) => {
    const { workspace_id, name } = req.body ?? {};
    const wsId = Number(workspace_id);
    if (!db.prepare('SELECT 1 FROM workspaces WHERE id = ?').get(wsId)) return res.status(404).json({ error: 'workspace not found' });
    if (!atLeast(workspaceLevel(db, req.user!, wsId), 'edit')) return res.status(403).json({ error: 'no edit right on this workspace' });
    const n = String(name ?? '').trim() || 'New board';
    const pos = (db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM boards WHERE workspace_id = ?').get(wsId) as { p: number }).p;
    const folderId = req.body?.folder_id ? Number(req.body.folder_id) : null;
    const out = db.prepare('INSERT INTO boards (workspace_id, folder_id, name, position, created_by) VALUES (?, ?, ?, ?, ?)').run(wsId, folderId, n, pos + 1000, req.user!.id);
    const id = Number(out.lastInsertRowid);
    if (req.body?.empty !== true) setupNewBoard(db, id);
    res.json({ id });
  });

  r.get('/boards/:id', (req, res) => {
    const id = Number(req.params.id);
    const b = db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as Board | undefined;
    if (!b) return res.status(404).json({ error: 'not found' });
    const level = boardLevel(db, req.user!, id);
    if (level === 'none') return res.status(403).json({ error: 'no access' });
    res.json({ board: { ...b, level } });
  });

  // admin creates workspaces (icon: emoji, or a coloured square with the initial)
  // Admin > Workspaces: rename / icon, reorder by drag, delete (only when no live boards are left)
  r.patch('/workspaces/:id', (req, res) => {
    if (req.user!.role !== 'admin') return res.status(403).json({ error: 'admin only' });
    const id = Number(req.params.id), b = req.body ?? {};
    if (!db.prepare('SELECT 1 FROM workspaces WHERE id = ?').get(id)) return res.status(404).json({ error: 'not found' });
    if (typeof b.name === 'string' && b.name.trim()) db.prepare('UPDATE workspaces SET name = ? WHERE id = ?').run(b.name.trim().slice(0, 60), id);
    if (typeof b.emoji === 'string') db.prepare('UPDATE workspaces SET emoji = ? WHERE id = ?').run(b.emoji.trim().slice(0, 8), id);
    if (/^#[0-9a-f]{6}$/i.test(String(b.color))) db.prepare('UPDATE workspaces SET color = ? WHERE id = ?').run(String(b.color), id);
    // privacy from Browse all workspaces > Edit. Open = every team member can view; Closed = only people given access
    const members = db.prepare("SELECT id FROM users WHERE active = 1 AND role != 'admin' AND COALESCE(kind, 'person') != 'agent'").all() as { id: number }[];
    if (b.privacy === 'open') for (const u of members) db.prepare("INSERT OR IGNORE INTO permissions (user_id, workspace_id, board_id, level) SELECT ?, ?, NULL, 'view' WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE user_id = ? AND workspace_id = ? AND board_id IS NULL)").run(u.id, id, u.id, id);
    if (b.privacy === 'closed') db.prepare("DELETE FROM permissions WHERE workspace_id = ? AND board_id IS NULL AND level = 'view' AND user_id IN (SELECT id FROM users WHERE role != 'admin')").run(id);
    res.json({ ok: true });
  });
  r.post('/workspaces/order', (req, res) => {
    if (req.user!.role !== 'admin') return res.status(403).json({ error: 'admin only' });
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : [];
    ids.forEach((id: number, i: number) => db.prepare('UPDATE workspaces SET position = ? WHERE id = ?').run(i + 1, id));
    res.json({ ok: true });
  });
  r.delete('/workspaces/:id', (req, res) => {
    if (req.user!.role !== 'admin') return res.status(403).json({ error: 'admin only' });
    const id = Number(req.params.id);
    const w = db.prepare('SELECT key, name FROM workspaces WHERE id = ?').get(id) as { key: string; name: string } | undefined;
    if (!w) return res.status(404).json({ error: 'not found' });
    if (['projects', 'archive'].includes(w.key)) return res.status(409).json({ error: `${w.name} is built in and cannot be deleted. You can rename it.` });
    const live = (db.prepare('SELECT COUNT(*) AS n FROM boards WHERE workspace_id = ? AND archived = 0').get(id) as { n: number }).n;
    if (live) return res.status(409).json({ error: `Move or archive the ${live} board${live === 1 ? '' : 's'} in ${w.name} first` });
    // archived boards stay in the Archive
    const arch = db.prepare("SELECT id FROM workspaces WHERE key = 'archive'").get() as { id: number } | undefined;
    if (arch) db.prepare('UPDATE boards SET workspace_id = ?, folder_id = NULL WHERE workspace_id = ?').run(arch.id, id);
    db.prepare('DELETE FROM workspaces WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  r.post('/workspaces', (req, res) => {
    if (req.user!.role !== 'admin') return res.status(403).json({ error: 'admin only' });
    const name = String(req.body?.name ?? '').trim();
    if (!name) return res.status(400).json({ error: 'Name is required' });
    const emoji = String(req.body?.emoji ?? '').trim().slice(0, 8);
    const color = /^#[0-9a-f]{6}$/i.test(String(req.body?.color)) ? String(req.body.color) : '#579bfc';
    const slug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'ws';
    let key = slug, n = 1;
    while (db.prepare('SELECT 1 FROM workspaces WHERE key = ?').get(key)) key = `${slug}-${++n}`;
    const pos = (db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM workspaces').get() as { p: number }).p;
    const id = Number(db.prepare("INSERT INTO workspaces (key, name, emoji, color, position) VALUES (?, ?, ?, ?, ?)").run(key, name, emoji, color, pos).lastInsertRowid);
    // Open = every active team member can see it; Closed = admins only until people are added in Permissions
    if (req.body?.privacy !== 'closed') {
      for (const u of db.prepare("SELECT id FROM users WHERE active = 1 AND role != 'admin' AND COALESCE(kind, 'person') != 'agent'").all() as { id: number }[])
        db.prepare("INSERT OR IGNORE INTO permissions (user_id, workspace_id, board_id, level) VALUES (?, ?, NULL, 'view')").run(u.id, id);
    }
    res.json({ id, key });
  });

  r.patch('/boards/:id', (req, res) => {
    const id = Number(req.params.id);
    const b = db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as Board | undefined;
    if (!b) return res.status(404).json({ error: 'not found' });
    if (!atLeast(boardLevel(db, req.user!, id), 'edit')) return res.status(403).json({ error: 'no edit right' });
    const { name, description, views, automations, meta, archived } = req.body ?? {};
    if (typeof name === 'string' && name.trim()) db.prepare('UPDATE boards SET name = ? WHERE id = ?').run(name.trim(), id);
    if (typeof description === 'string') db.prepare('UPDATE boards SET description = ? WHERE id = ?').run(description.trim(), id);
    if (Array.isArray(views) && views.length) db.prepare('UPDATE boards SET views = ? WHERE id = ?').run(JSON.stringify(views.map((v: any) => ({ n: String(v.n || 'View'), t: ['table', 'cal', 'gantt', 'kanban', 'hub'].includes(v.t) ? v.t : 'table', ...(v.col ? { col: String(v.col) } : {}), ...(v.month ? { month: String(v.month).slice(0, 7) } : {}), ...(v.filters ? { filters: cleanFilters(v.filters) } : {}), ...(v.fmode === 'or' ? { fmode: 'or' } : {}),
      // Sort / Hide / Group by are kept with the view (they were dropped on save before)
      ...(v.sort && Number(v.sort.col) ? { sort: { col: Number(v.sort.col), dir: v.sort.dir === 'desc' ? 'desc' : 'asc' } } : {}),
      ...(Array.isArray(v.hide) && v.hide.length ? { hide: v.hide.map(Number).filter(Boolean) } : {}),
      ...(Number(v.groupBy) ? { groupBy: Number(v.groupBy) } : {}) }))), id);
    if (Array.isArray(automations)) {
      if (req.user!.role !== 'admin') return res.status(403).json({ error: 'admin only' });
      db.prepare('UPDATE boards SET automations = ? WHERE id = ?').run(JSON.stringify(automations), id);
    }
    if (meta && typeof meta === 'object') {
      const cur = JSON.parse((db.prepare('SELECT meta FROM boards WHERE id = ?').get(id) as { meta: string }).meta);
      let next: any;
      try { next = cleanMeta(cur, meta); } catch (e: any) { return res.status(400).json({ error: e.message }); }
      db.prepare('UPDATE boards SET meta = ? WHERE id = ?').run(JSON.stringify(next), id);
      // project card length / package changed: the board name follows ("... | Premium")
      const src = next.project?.src_item;
      if (src && meta.project) projectSync(db, Number(src), req.user!.id);
    }
    if (typeof archived === 'boolean') db.prepare('UPDATE boards SET archived = ? WHERE id = ?').run(archived ? 1 : 0, id);
    // Move to workspace (admin), optionally into one of its folders; goes to the top
    if (req.body?.workspace_id != null) {
      if (req.user!.role !== 'admin') return res.status(403).json({ error: 'admin only' });
      const wid = Number(req.body.workspace_id);
      if (!db.prepare('SELECT 1 FROM workspaces WHERE id = ?').get(wid)) return res.status(400).json({ error: 'no such workspace' });
      const fid = req.body.folder_id != null && db.prepare('SELECT 1 FROM folders WHERE id = ? AND workspace_id = ?').get(Number(req.body.folder_id), wid) ? Number(req.body.folder_id) : null;
      db.prepare('UPDATE boards SET position = position + 1 WHERE workspace_id = ? AND folder_id IS ?').run(wid, fid);
      db.prepare('UPDATE boards SET workspace_id = ?, folder_id = ?, position = 0 WHERE id = ?').run(wid, fid, id);
    }
    res.json({ ok: true });
  });

  r.delete('/boards/:id', (req, res) => {
    const id = Number(req.params.id);
    const b = db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as Board | undefined;
    if (!b) return res.status(404).json({ error: 'not found' });
    // Deleting a board needs edit on the whole workspace, not just the board.
    if (!atLeast(workspaceLevel(db, req.user!, b.workspace_id), 'edit')) return res.status(403).json({ error: 'no edit right on this workspace' });
    // boards with a key have behaviour of their own (Project Register, payments, schedules ...)
    if ((b as any).key && req.user!.role !== 'admin') return res.status(403).json({ error: 'The app needs this board. Only an admin can delete it.' });
    db.prepare('DELETE FROM boards WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  return r;
}
