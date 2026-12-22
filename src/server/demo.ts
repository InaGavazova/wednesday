// Optional example content, offered on the first-run page. Every name below is made up.
import { localDay } from './day.js';
import { writeCell } from './values.js';
import type { DB } from './db.js';
import { createProject, projectSync } from './projects.js';

const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return localDay(d); };

type Cell = string | number | boolean | number[] | { from: string; to: string } | { url: string; text: string };
/** Add one row; status and dropdown cells are given by label. */
function addRow(db: DB, key: string, group: number, name: string, cells: Record<string, Cell>, userId: number): number {
  const b = db.prepare('SELECT id FROM boards WHERE key = ?').get(key) as { id: number };
  const g = (db.prepare('SELECT id FROM groups WHERE board_id = ? ORDER BY position, id').all(b.id) as { id: number }[])[group];
  const pos = (db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM items WHERE group_id = ?').get(g.id) as { p: number }).p;
  const id = Number(db.prepare('INSERT INTO items (board_id, group_id, name, position, created_by) VALUES (?, ?, ?, ?, ?)').run(b.id, g.id, name, pos, userId).lastInsertRowid);
  for (const [title, v] of Object.entries(cells)) {
    const c = db.prepare('SELECT id, type, settings FROM columns WHERE board_id = ? AND title = ?').get(b.id, title) as { id: number; type: string; settings: string } | undefined;
    if (!c) continue;
    const st = JSON.parse(c.settings);
    const value = c.type === 'status' ? st.labels.find((l: any) => l.label === v)?.id : c.type === 'dropdown' ? [st.options.find((o: any) => o.label === v)?.id] : v;
    if (value != null) writeCell(db, userId, id, c.id, value);
  }
  return id;
}

export function seedDemo(db: DB, userId: number) {
  const me = [userId];
  const register: [string, Record<string, Cell>][] = [
    ['1001', { Date: day(-30), Client: 'Example Bakery', 'Project name': 'Website refresh', Package: 'Standard', Industry: 'Retail', Channel: 'Website', Budget: 4200, Expense: 350, 'Expense Description': 'Stock photos', People: me }],
    ['1002', { Date: day(-12), Client: 'Sample School', 'Project name': 'Spring campaign', Package: 'Premium', Industry: 'Education', Channel: 'Referral', Budget: 7800, Expense: 900, 'Expense Description': 'Print', People: me }],
    ['1003', { Date: day(-3), Client: 'Example Bakery', 'Project name': 'Newsletter', Package: 'Basic', Industry: 'Retail', Channel: 'Returning client', Budget: 1200, People: me }],
  ];
  // The same steps for every project, as days from its start: the Gantt of each project board has bars
  const steps: [number, number?][] = [[0, 2], [3, 4], [5, 9], [10, 12], [13], [14, 17], [18], [19], [20, 26], [27], [28, 30]];
  const plan = (start: number) => steps.map(([a, b]): [string, string, string?] => {
    const to = start + (b ?? a);
    return [to < 0 ? 'Done' : start + a <= 0 ? 'In progress' : '', day(start + a), b === undefined ? undefined : day(to)];
  });
  register.forEach(([name, cells], i) => projectSync(db, addRow(db, 'register', 0, name, cells, userId), userId, true, plan([-30, -12, -3][i])));
  createProject(db, { name: 'Office move', tpl: 'project', folder: 'Internal projects', userId, dates: plan(-14) });
  addRow(db, 'tasks', 0, 'Try dragging this task to another group', { 'Task owner': me, Status: 'In progress', 'Due date': day(0), Priority: 'High' }, userId);
  addRow(db, 'tasks', 0, 'Invite your team (Admin > Users)', { 'Task owner': me, 'Due date': day(2), Priority: 'Medium' }, userId);
  addRow(db, 'tasks', 0, 'Set your name, logo and colours (Admin > Branding)', { 'Task owner': me, 'Due date': day(3), Priority: 'Medium' }, userId);
  addRow(db, 'hub', 2, 'Welcome guide', { 'Added by': me, Notes: 'Everyone can add links, files and notes here.' }, userId);
  addRow(db, 'crm-leads', 0, 'Jamie Example', { Company: 'Demo Garden', Email: 'jamie@example.com', Owner: me, Channel: 'Event', Temperature: 'Cold', 'Follow up': day(5) }, userId);
  addRow(db, 'crm-opp', 0, 'Sam Sample', { Company: 'Test Museum', Owner: me, Stage: 'Proposal sent', 'Deal Value': 3500, 'Follow up date': day(4) }, userId);
  addRow(db, 'contacts', 0, 'Robin Placeholder', { Email: 'robin@example.com', Company: 'Example Bakery', Type: 'Customer' }, userId);
  addRow(db, 'cashflow', 0, 'Last month', { Income: 9400, Expenses: 6100, Date: day(-30) }, userId);
}
