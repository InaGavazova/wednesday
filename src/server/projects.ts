// Project boards (Projects workspace): created from a template, and kept in step with their row in the Project Register.
// A register row whose name starts with a number ("1001") creates a project board and an All Payments item.
import type { DB } from './db.js';
import { publishingAutos, DEFAULT_LABELS, GANTT_HIDDEN, PROJECT_COLS, PROJECT_VIEWS, TEMPLATES, colSettings, engineType } from './structure.js';
import { logActivity, copyValues } from './routes/board-engine.js';

export type ProjectMeta = { short: string; pkg: string; ret: boolean; tpl: string; brief: string; folder: string; src_item?: number; payment_item?: number };
export const REGISTER = 'register';

const projectsWs = (db: DB) => (db.prepare("SELECT id FROM workspaces WHERE key = 'projects'").get() as { id: number }).id;
/** Folders offered by "+ Create project": the folders of the Projects workspace, without Schedules. */
export function projectFolderChoices(db: DB): string[] {
  return (db.prepare("SELECT name FROM folders WHERE workspace_id = ? AND name <> 'Schedules' ORDER BY position, id").all(projectsWs(db)) as { name: string }[]).map(f => f.name);
}
function folderId(db: DB, name?: string): number | null {
  const f = db.prepare("SELECT id FROM folders WHERE workspace_id = ? AND name <> 'Schedules' ORDER BY name = ? DESC, position, id LIMIT 1").get(projectsWs(db), name ?? '') as { id: number } | undefined;
  return f?.id ?? null;
}

/** dates: one [status label, from, to] per template row, in order (used by the demo data). */
export type CreateProject = { name: string; tpl?: string; folder?: string; userId: number; meta?: Partial<ProjectMeta>; dates?: [string, string, string?][] };

/** Create a project board from a template. Returns the board id. */
export function createProject(db: DB, o: CreateProject): number {
  const tpl = TEMPLATES[o.tpl ?? ''] ? o.tpl! : 'project';
  const ws = projectsWs(db);
  const short = o.meta?.short ?? (o.name.split('|').pop() ?? o.name).trim();
  const meta: { project: ProjectMeta } = { project: { short, pkg: '', ret: false, tpl, brief: '', folder: '', ...o.meta } };
  const groups = TEMPLATES[tpl].g;
  const autos = [...publishingAutos(groups.map(g => g[0])), { s: 'When an item is created, assign creator as Task owner', on: 'create', col: 'Task owner', live: true }];
  const pos = (db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM boards WHERE workspace_id = ?').get(ws) as { p: number }).p;
  const id = Number(db.prepare("INSERT INTO boards (workspace_id, folder_id, name, position, description, term, views, automations, meta, created_by) VALUES (?, ?, ?, ?, '', 'task', ?, ?, ?, ?)")
    .run(ws, folderId(db, o.folder), o.name, pos, JSON.stringify(PROJECT_VIEWS), JSON.stringify(autos), JSON.stringify(meta), o.userId).lastInsertRowid);
  const cols = PROJECT_COLS.map(([t, k, x], i) => ({ t, id: Number(db.prepare('INSERT INTO columns (board_id, title, type, settings, position) VALUES (?, ?, ?, ?, ?)').run(id, t, engineType(k), JSON.stringify(colSettings(k, x)), i).lastInsertRowid), labels: k === 'status' ? Object.keys(x ?? DEFAULT_LABELS) : [] }));
  const col = (t: string) => cols.find(c => c.t === t)!;
  const setv = (item: number, c: number, v: unknown) => db.prepare('INSERT INTO item_values (item_id, column_id, value) VALUES (?, ?, ?)').run(item, c, JSON.stringify(v));
  let k = 0;
  groups.forEach(([gname, color, items], gi) => {
    const gid = Number(db.prepare('INSERT INTO groups (board_id, name, color, position) VALUES (?, ?, ?, ?)').run(id, gname, color, gi).lastInsertRowid);
    items.forEach((n, ii) => {
      const it = Number(db.prepare('INSERT INTO items (board_id, group_id, name, position, created_by) VALUES (?, ?, ?, ?, ?)').run(id, gid, n === 'Project name' ? short : n, ii, o.userId).lastInsertRowid);
      setv(it, col('Task owner').id, [o.userId]);
      if (!GANTT_HIDDEN.includes(n)) setv(it, col('Show in Gantt').id, true);
      const d = o.dates?.[k++];
      const li = d?.[0] ? col('Status').labels.indexOf(d[0]) : -1;
      if (li >= 0) setv(it, col('Status').id, li);
      if (d?.[1]) setv(it, col('Task Timeline').id, { from: d[1], to: d[2] ?? d[1] });
    });
  });
  logActivity(db, id, null, o.userId, 'project_created', { template: TEMPLATES[tpl].n });
  return id;
}

// ---------------------------------------------------------------- Project Register -> project board + All Payments
function rowValues(db: DB, itemId: number): { name: string; v: Record<string, any> } {
  const it = db.prepare('SELECT name FROM items WHERE id = ?').get(itemId) as { name: string };
  const v: Record<string, any> = {};
  for (const r of db.prepare('SELECT c.title, c.type, c.settings, iv.value FROM columns c JOIN item_values iv ON iv.column_id = c.id WHERE iv.item_id = ?').all(itemId) as any[]) {
    const val = JSON.parse(r.value);
    v[r.title] = r.type === 'status' ? JSON.parse(r.settings).labels?.find((l: any) => l.id === val)?.label ?? '' : val;
  }
  return { name: it.name, v };
}
const projectNumber = (name: string) => /^\s*(\d{3,})\b/.exec(name)?.[1] ?? null;

function linkedBoard(db: DB, itemId: number): { id: number; meta: { project: ProjectMeta } } | undefined {
  const r = db.prepare("SELECT id, meta FROM boards WHERE json_extract(meta, '$.project.src_item') = ? ORDER BY id LIMIT 1").get(itemId) as { id: number; meta: string } | undefined;
  return r && { id: r.id, meta: JSON.parse(r.meta) };
}

/** "<number> | <client> | <project> | <package>", without the parts that are still empty. */
export function projectTitle(num: string, client: string, project: string, pkg: string) {
  return [num, client, project, pkg].map(s => s.trim()).filter(Boolean).join(' | ');
}

/** Called after any change to an item. Only acts on Project Register rows with a project number. */
export function projectSync(db: DB, itemId: number, userId: number, created = false): { createdBoard?: number } {
  const it = db.prepare('SELECT i.board_id, i.parent_id, b.key FROM items i JOIN boards b ON b.id = i.board_id WHERE i.id = ?').get(itemId) as { board_id: number; parent_id: number | null; key: string | null } | undefined;
  if (!it || it.parent_id || it.key !== REGISTER) return {};
  const row = rowValues(db, itemId);
  const num = projectNumber(row.name);
  if (!num) return {};
  const out: { createdBoard?: number } = {};
  const client = String(row.v.Client ?? '').trim(), pname = String(row.v['Project name'] ?? '').trim();

  // Returning client: ticked automatically when the client already appears on another row of the register
  if (client && !row.v['Returning client']) {
    const seen = db.prepare(`SELECT 1 FROM items i JOIN item_values iv ON iv.item_id = i.id JOIN columns c ON c.id = iv.column_id
      WHERE i.board_id = ? AND c.title = 'Client' AND i.id < ? AND lower(json_extract(iv.value, '$')) = lower(?) LIMIT 1`).get(it.board_id, itemId, client);
    const rc = seen && db.prepare("SELECT id FROM columns WHERE board_id = ? AND title = 'Returning client'").get(it.board_id) as { id: number } | undefined;
    if (rc) { db.prepare('INSERT OR REPLACE INTO item_values (item_id, column_id, value) VALUES (?, ?, ?)').run(itemId, rc.id, 'true'); row.v['Returning client'] = true; }
  }

  // "1001 | Something" typed as the name fills the project part until the Project name column has a value
  const typed = row.name.includes('|') ? row.name.split('|').slice(1).join('|').trim() : '';
  const title = projectTitle(num, client, pname || typed, String(row.v.Package ?? ''));
  const payName = client || num;
  const payProject = (ap: number, item: number, v: string) => {
    const pc = db.prepare("SELECT id FROM columns WHERE board_id = ? AND title = 'Project'").get(ap) as { id: number } | undefined;
    if (pc && v) db.prepare('INSERT OR REPLACE INTO item_values (item_id, column_id, value) VALUES (?, ?, ?)').run(item, pc.id, JSON.stringify(v));
  };

  let lb = linkedBoard(db, itemId);
  if (!lb && created) {
    const bid = createProject(db, { name: title, userId, meta: { src_item: itemId, short: pname || typed || num } });
    out.createdBoard = bid;
    lb = linkedBoard(db, itemId)!;
    const ap = db.prepare("SELECT id FROM boards WHERE key = 'allpay'").get() as { id: number } | undefined;
    const g = ap && db.prepare('SELECT id FROM groups WHERE board_id = ? ORDER BY position, id LIMIT 1').get(ap.id) as { id: number } | undefined;
    if (ap && g) {
      const pos = (db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM items WHERE board_id = ?').get(ap.id) as { p: number }).p;
      const ai = Number(db.prepare('INSERT INTO items (board_id, group_id, name, position, created_by) VALUES (?, ?, ?, ?, ?)').run(ap.id, g.id, payName, pos, userId).lastInsertRowid);
      payProject(ap.id, ai, pname || typed);
      const pp = db.prepare("SELECT id FROM columns WHERE board_id = ? AND type = 'people' LIMIT 1").get(ap.id) as { id: number } | undefined;
      if (pp) db.prepare('INSERT INTO item_values (item_id, column_id, value) VALUES (?, ?, ?)').run(ai, pp.id, JSON.stringify([userId]));
      copyValues(db, itemId, it.board_id, ai, ap.id); // the date and people carry over too
      lb.meta.project.payment_item = ai;
      logActivity(db, ap.id, ai, userId, 'automation', { rule: 'New Project Register item creates an All Payments item' });
    }
    logActivity(db, it.board_id, itemId, userId, 'automation', { rule: 'New Project Register item creates a project board', board: title });
  }
  if (!lb) return out;

  // Keep the project board and its payment item in step. Links set on the board stay.
  const p = lb.meta.project;
  p.pkg = row.v.Package ?? '';
  p.ret = !!row.v['Returning client'];
  p.short = pname || p.short;
  db.prepare('UPDATE boards SET name = ?, meta = ? WHERE id = ?').run(title, JSON.stringify(lb.meta), lb.id);
  const pay = p.payment_item && db.prepare("SELECT i.board_id FROM items i JOIN boards b ON b.id = i.board_id WHERE i.id = ? AND b.key IN ('allpay', 'finpay')").get(p.payment_item) as { board_id: number } | undefined;
  if (pay) {
    payProject(pay.board_id, p.payment_item!, pname);
    db.prepare("UPDATE items SET name = ?, updated_at = datetime('now') WHERE id = ? AND name != ?").run(payName, p.payment_item!, payName);
  }
  return out;
}
