import { localDay } from '../day.js';
import { Router } from 'express';
import type { DB } from '../db.js';
import { requireUser } from '../auth.js';
import { boardLevel } from '../perms.js';

/** Returns today and the Sunday that ends this week. */
export function weekBounds(now = new Date()) {
  const dow = (now.getDay() + 6) % 7;
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (6 - dow));
  return { today: localDay(now), weekEnd: localDay(end) };
}

// Boards whose date only records when something happened: they would be noise in My work.
const RECORD_BOARDS = new Set(['register', 'wins', 'losts', 'allpay', 'finpay', 'expenses', 'cashflow', 'contacts']);
export const isRecordBoard = (key: string | null) => !!key && RECORD_BOARDS.has(key);
// Labels that mean the work is finished.
const FINISHED = /^(done|won|lost|fully paid|paid|approved|finished|completed)$/i;

export function myworkRoutes(db: DB) {
  const r = Router();
  r.use(requireUser());

  // every item the person is tagged on (a People column) that has a date. Groups: Overdue, Today, This week.
  // Done items and archived boards/items are left out.
  r.get('/mywork', (req, res) => {
    const me = req.user!;
    const { today, weekEnd } = weekBounds(req.query.today ? new Date(String(req.query.today) + 'T12:00') : new Date());
    const boards = db.prepare("SELECT id, name, key FROM boards WHERE kind = 'board' AND archived = 0").all() as { id: number; name: string; key: string | null }[];
    const rows: any[] = [];
    for (const b of boards) {
      if (isRecordBoard(b.key) || boardLevel(db, me, b.id) === 'none') continue;
      const cols = db.prepare('SELECT id, title, type, settings FROM columns WHERE board_id = ? AND is_subitem = 0 ORDER BY position').all(b.id) as any[];
      const people = cols.filter(c => c.type === 'people');
      // a date column can be kept out of My Schedule / My Work (column menu)
      const shown = cols.filter(c => !JSON.parse(c.settings || '{}').no_mywork);
      const dateC = shown.find(c => c.type === 'date') ?? shown.find(c => c.type === 'timeline');
      if (!people.length || !dateC) continue;
      // the board's real Status column (not Package, Industry ...)
      const sts = cols.filter(c => c.type === 'status');
      const status = sts.find(c => c.title === 'Status') ?? sts.find(c => /status|stage/i.test(c.title)) ?? (sts.length === 1 ? sts[0] : undefined);
      const items = db.prepare('SELECT i.id, i.name, g.name AS group_name, g.color FROM items i LEFT JOIN groups g ON g.id = i.group_id WHERE i.board_id = ? AND i.archived = 0 AND i.parent_id IS NULL').all(b.id) as any[];
      for (const it of items) {
        const vals = new Map((db.prepare('SELECT column_id, value FROM item_values WHERE item_id = ?').all(it.id) as any[]).map(v => [v.column_id, JSON.parse(v.value)]));
        if (!people.some(p => (vals.get(p.id) ?? []).includes(me.id))) continue;
        const dv = vals.get(dateC.id);
        if (!dv) continue;
        const a = typeof dv === 'object' ? dv.from : dv, e = typeof dv === 'object' ? dv.to : dv;
        let st: any = null;
        if (status) {
          const l = JSON.parse(status.settings).labels?.find((x: any) => x.id === vals.get(status.id));
          if (l && FINISHED.test(l.label.trim())) continue;
          st = l ? { label: l.label, color: l.color, col: status.id } : { label: '', color: '#c4c4c4', col: status.id };
        }
        const cat = e < today ? 'overdue' : a <= today ? 'today' : a <= weekEnd ? 'week' : null;
        if (!cat) continue;
        rows.push({ item_id: it.id, name: it.name, board_id: b.id, board: b.name, group: it.group_name, color: it.color, date_col: dateC.id, date_type: dateC.type, from: a, to: e, status: st, cat });
      }
    }
    // by the date the page shows: a timeline shows its end date, a date column its day; then by name
    const shown = (r: any) => (r.date_type === 'timeline' ? r.to : r.from) as string;
    rows.sort((x, y) => shown(x).localeCompare(shown(y)) || String(x.name).localeCompare(String(y.name)) || x.item_id - y.item_id);
    res.json({ today, weekEnd, items: rows });
  });
  return r;
}
