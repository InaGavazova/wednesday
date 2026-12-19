// The boards a new installation starts with. Everything here is only a starting point: columns, groups, labels,
// views and automations can be changed in the app. Boards that the code refers to have a "key".
import type { DB } from './db.js';
import { getSetting, setSetting } from './settings.js';
import type { Auto } from './automations.js';

type ColDef = [title: string, kind: string, extra?: any];
type GroupDef = [name: string, color: string];
type View = { n: string; t: 'table' | 'cal' | 'gantt' | 'kanban' | 'hub'; col?: string; month?: string };
export type BoardDef = { key: string; name: string; cols: ColDef[]; groups: GroupDef[]; desc?: string; term?: string; views?: View[]; autos?: Auto[]; meta?: any };

export const DEFAULT_LABELS: Record<string, string> = { 'In progress': '#fdab3d', Done: '#00c875', Stuck: '#df2f4a' };
const L = {
  task: DEFAULT_LABELS,
  pkg: { Basic: '#007eb5', Standard: '#9d50dd', Premium: '#037f4c' },
  industry: { Technology: '#579bfc', Health: '#ff5ac4', Finance: '#9cd326', Education: '#ffcb00', Retail: '#ff7575', Other: '#c4c4c4' },
  channel: { Website: '#007eb5', Referral: '#9d50dd', Social: '#ff5ac4', Event: '#fdab3d', 'Returning client': '#66ccff' },
  pay: { 'Not Paid': '#bb3354', 'Half Paid': '#ffcb00', 'Fully Paid': '#00c875', Overdue: '#df2f4a', 'Written off': '#757575' },
  stage: { New: '#66ccff', 'Meeting booked': '#ffcb00', 'Proposal sent': '#9d50dd', Negotiation: '#fdab3d', Won: '#00c875', Lost: '#df2f4a' },
};

// ---- project templates ("+ Create project")
const REVIEW = 'Client Review and Adjustments';
/** Placeholder item: it gets the project's short name. */
const PROJECT_NAME = 'Project name';
const WRAP: [string, string, string[]] = ['Project Wrap-up', '#784bd1', ['Handover files', 'Final invoice', 'Project retrospective']];
const PORTFOLIO: [string, string, string[]] = ['Portfolio', '#df2f4a', [PROJECT_NAME]];
export const TEMPLATES: Record<string, { n: string; g: [string, string, string[]][] }> = {
  project: { n: 'Project', g: [['Planning', '#ff642e', ['Client materials', 'Brief', 'Project plan']], ['Design', '#fdab3d', ['Concept', REVIEW, 'Design', REVIEW, 'Client Confirmation']], ['Production', '#00c875', ['First draft', REVIEW, 'Final version']], WRAP, PORTFOLIO] },
  website: { n: 'Website', g: [['Discovery', '#ff642e', ['Goals and audience', 'Sitemap', REVIEW]], ['Design', '#fdab3d', ['Wireframes', 'Visual design', REVIEW]], ['Development', '#00c875', ['Build', 'Content', 'Testing', REVIEW]], ['Launch', '#579bfc', ['Go live', 'Training']], WRAP, PORTFOLIO] },
  campaign: { n: 'Campaign', g: [['Strategy', '#ff642e', ['Brief', 'Audience and channels', REVIEW]], ['Content', '#fdab3d', ['Copy', 'Visuals', REVIEW]], ['Launch', '#00c875', ['Schedule posts', 'Launch', 'Monitor results']], WRAP, PORTFOLIO] },
  simple: { n: 'Simple', g: [['To do', '#579bfc', ['First task']], ['Project Wrap-up', '#784bd1', ['Handover files']]] },
};
/** Template rows that start hidden from the Gantt chart the client sees. */
export const GANTT_HIDDEN = ['Handover files', 'Final invoice', 'Project retrospective', PROJECT_NAME];
export const PROJECT_COLS: ColDef[] = [['Task owner', 'people'], ['Status', 'status', L.task], ['Task Timeline', 'timeline'], ['Show in Gantt', 'check', { def: true }]];
export const PROJECT_VIEWS: View[] = [{ n: 'Main table', t: 'table' }, { n: 'Gantt', t: 'gantt', col: 'Task Timeline' }, { n: 'Calendar', t: 'cal', col: 'Task Timeline' }];

const STD_VIEWS: View[] = [{ n: 'Main table', t: 'table' }, { n: 'Gantt', t: 'gantt' }, { n: 'Calendar', t: 'cal' }];
const creator = (c: string): Auto => ({ s: `When an item is created, assign creator as ${c}`, on: 'create', col: c, live: true });

/** Personal schedule boards (made by the invite form, see schedules.ts). */
export const SCHEDULE: Omit<BoardDef, 'key' | 'name'> = {
  cols: [['Person', 'people'], ['Status', 'status', L.task], ['Date', 'date']],
  groups: [['Projects', '#579bfc'], ['Internal', '#00c875'], ['Time off', '#ff007f'], ['Not confirmed', '#fdab3d']],
  views: [{ n: 'Calendar', t: 'cal', col: 'Date' }, { n: 'Main table', t: 'table' }, { n: 'Gantt', t: 'gantt', col: 'Date' }],
  autos: [creator('Person'), { s: 'When Status changes to Done, move item to archive', on: 'status', col: 'Status', val: 'Done', act: 'archive', live: true }],
  term: 'task',
};

export const BOARDS: BoardDef[] = [
  // ---- Projects
  { key: 'register', name: 'Project Register', term: 'project', groups: [['Projects', '#579bfc']],
    cols: [['Date', 'date'], ['Client', 'text'], ['Project name', 'text'], ['Package', 'status', L.pkg], ['Industry', 'status', L.industry], ['Channel', 'status', L.channel], ['Returning client', 'check'], ['Budget', 'num', { u: '€', sum: 1 }], ['Expense', 'num', { u: '€', sum: 1 }], ['Expense Description', 'text'], ['Revenue', 'formula', { u: '€', sum: 1, f: '{Budget}-{Expense}' }], ['People', 'people']],
    desc: 'One row per project. A row whose name starts with a number ("1001") creates a project board and an All Payments item.\n"Create a new month" adds a view with only that month\'s projects.',
    autos: [creator('People'), { s: 'When a numbered item is created, create its project board and an All Payments item', on: 'create', act: 'project-board', live: true }] },
  // ---- Team
  { key: 'tasks', name: 'Team Tasks', cols: [['Task owner', 'people'], ['Status', 'status', L.task], ['Due date', 'date'], ['Priority', 'status', { High: '#df2f4a', Medium: '#fdab3d', Low: '#579bfc' }], ['Notes', 'long']], groups: [['To do', '#579bfc'], ['Later', '#c4c4c4']], term: 'task', views: [{ n: 'Main table', t: 'table' }, { n: 'Kanban', t: 'kanban', col: 'Status' }, { n: 'Calendar', t: 'cal', col: 'Due date' }], autos: [creator('Task owner')] },
  { key: 'hub', name: 'Knowledge Hub', cols: [['Added by', 'people'], ['Link', 'link'], ['Notes', 'long'], ['Files', 'file']],
    groups: [['Inspiration', '#ff5ac4'], ['Tools', '#579bfc'], ['Guides', '#00c875'], ['Articles', '#a25ddc']],
    views: [{ n: 'Hub', t: 'hub' }, ...STD_VIEWS], meta: { open_add: true }, autos: [creator('Added by')], desc: 'Links, tools, guides and files worth sharing. Everyone can add to it.' },
  { key: 'timeoff', name: 'Time Off', cols: [['People', 'people'], ['Dates', 'timeline'], ['Status', 'status', { Requested: '#fdab3d', Approved: '#00c875', Declined: '#df2f4a' }], ['Notes', 'long']], groups: [['Vacation', '#00c875'], ['Sick leave', '#df2f4a']], views: [{ n: 'Calendar', t: 'cal', col: 'Dates' }, { n: 'Main table', t: 'table' }], autos: [creator('People')] },
  // ---- Sales
  { key: 'crm-leads', name: 'Leads', term: 'lead', cols: [['Company', 'text'], ['Email', 'text'], ['Owner', 'people'], ['Channel', 'status', L.channel], ['Temperature', 'status', { Cold: '#579bfc', Warm: '#00c875' }], ['Follow up', 'date'], ['Notes', 'long']], groups: [['New', '#66ccff'], ['Contacted', '#fdab3d']], views: [{ n: 'Main table', t: 'table' }, { n: 'Kanban', t: 'kanban', col: 'Temperature' }],
    autos: [creator('Owner'), { s: 'When Temperature changes to Warm, move item to Opportunities', on: 'status', col: 'Temperature', val: 'Warm', act: 'move', to: 'crm-opp', live: true }] },
  { key: 'crm-opp', name: 'Opportunities', term: 'deal', cols: [['Company', 'text'], ['Owner', 'people'], ['Stage', 'status', L.stage], ['Deal Value', 'num', { u: '€', sum: 1 }], ['Follow up date', 'date'], ['Won', 'button', 'Won'], ['Lost', 'button', 'Lost']], groups: [['Open deals', '#fdab3d']], views: [{ n: 'Main table', t: 'table' }, { n: 'Kanban', t: 'kanban', col: 'Stage' }],
    autos: [creator('Owner'), { s: 'When Stage changes to Won, move item to Won Deals', on: 'status', col: 'Stage', val: 'Won', act: 'move', to: 'wins', live: true }, { s: 'When Won is clicked, move item to Won Deals', on: 'button', col: 'Won', act: 'move', to: 'wins', live: true }, { s: 'When Lost is clicked, move item to Lost Deals', on: 'button', col: 'Lost', act: 'move', to: 'losts', live: true }] },
  { key: 'wins', name: 'Won Deals', term: 'deal', cols: [['Company', 'text'], ['Owner', 'people'], ['Stage', 'status', L.stage], ['Deal Value', 'num', { u: '€', sum: 1 }], ['Date', 'date'], ['Contacts', 'relation', 'contacts']], groups: [['Won', '#00c875']], views: [{ n: 'Main table', t: 'table' }] },
  { key: 'losts', name: 'Lost Deals', term: 'deal', cols: [['Company', 'text'], ['Owner', 'people'], ['Stage', 'status', L.stage], ['Reason', 'dropdown', ['Budget', 'Timing', 'No reply', 'Not a good fit', 'Chose someone else']], ['Deal Value', 'num', { u: '€' }], ['Follow up date', 'date']], groups: [['Lost', '#df2f4a']], views: [{ n: 'Main table', t: 'table' }] },
  { key: 'clients', name: 'Client Management', term: 'client', cols: [['Company', 'text'], ['Follow up', 'date'], ['People', 'people'], ['Status', 'status', L.task], ['New offer', 'button', 'New offer'], ['No Follow up', 'button', 'Remove'], ['Notes', 'long']], groups: [['Clients', '#00c875']], views: STD_VIEWS, desc: 'Follow ups with current and past clients.',
    autos: [creator('People'), { s: 'When New offer is clicked, move item to Opportunities', on: 'button', col: 'New offer', act: 'move', to: 'crm-opp', live: true }, { s: 'When No Follow up is clicked, delete item', on: 'button', col: 'No Follow up', act: 'delete', live: true }] },
  { key: 'contacts', name: 'Contacts', term: 'contact', cols: [['Email', 'text'], ['Phone', 'phone'], ['Company', 'text'], ['Type', 'status', { Lead: '#9cd326', Customer: '#9d50dd', Partner: '#fdab3d', Vendor: '#225091' }], ['Deals', 'relation', 'wins'], ['Notes', 'long']], groups: [['Contacts', '#579bfc']], views: [{ n: 'Main table', t: 'table' }, { n: 'Kanban', t: 'kanban', col: 'Type' }] },
  // ---- Finance
  { key: 'allpay', name: 'All Payments', term: 'payment', cols: [['Project', 'text'], ['Date', 'date'], ['Gross Payment (USD)', 'num', { u: '$', sum: 1 }], ['Net Payment (EUR)', 'num', { u: '€', sum: 1 }], ['Deposit', 'num', { u: '€', sum: 1 }], ['Remaining Payment', 'num', { u: '€', sum: 1 }], ['Status', 'status', L.pay], ['Finalized', 'button', 'Finalize'], ['People', 'people']], groups: [['Payments', '#037f4c']], views: STD_VIEWS,
    desc: 'A USD amount is converted to EUR at the European Central Bank rate of the payment date, rounded down.',
    autos: [creator('People'), { s: 'When Finalize is clicked, move item to Finalized Payments', on: 'button', col: 'Finalized', act: 'move', to: 'finpay', live: true }, { s: 'When Gross Payment (USD) changes, set Net Payment (EUR) at the ECB rate, rounded down', on: 'value', col: 'Gross Payment (USD)', act: 'usd-eur', live: true }, { s: 'When Date arrives and only if Status is Not Paid, notify admins "Payment due"', on: 'date', col: 'Date', ccol: 'Status', cval: 'Not Paid', act: 'notify', admins: true, msg: 'Payment due', live: true }, { s: 'When Status changes to Written off, move item to Finalized Payments', on: 'status', col: 'Status', val: 'Written off', act: 'move', to: 'finpay', live: true }] },
  { key: 'finpay', name: 'Finalized Payments', term: 'payment', cols: [['Project', 'text'], ['Date', 'date'], ['Net Payment (EUR)', 'num', { u: '€', sum: 1 }], ['Deposit', 'num', { u: '€' }], ['Remaining Payment', 'num', { u: '€' }], ['Status', 'status', L.pay]], groups: [['Finalized', '#037f4c']], views: [{ n: 'Main table', t: 'table' }],
    autos: [{ s: 'When Status changes to Fully Paid, archive the item', on: 'status', col: 'Status', val: 'Fully Paid', act: 'archive', live: true }] },
  { key: 'expenses', name: 'Expenses', term: 'expense', cols: [['Date', 'date'], ['Amount', 'num', { u: '€', sum: 1 }], ['Notes', 'long']], groups: [['Fixed costs', '#579bfc'], ['Other costs', '#ff007f']], views: [{ n: 'Main table', t: 'table' }] },
  { key: 'cashflow', name: 'Cashflow', term: 'month', cols: [['Income', 'num', { u: '€', sum: 1, color: '#00c875' }], ['Expenses', 'num', { u: '€', sum: 1, color: '#df2f4a' }], ['Net cash', 'formula', { u: '€', sum: 1, f: '{Income}-{Expenses}', color: '#579bfc' }], ['Margin', 'formula', { u: '%', r: 1, f: 'ROUND(({Income}-{Expenses})/{Income}*100)' }], ['Date', 'date']], groups: [['This year', '#037f4c']], views: [{ n: 'Main table', t: 'table' }] },
  // ---- Marketing
  { key: 'publishing', name: 'Publishing', term: 'post', cols: [['Person', 'people'], ['Status', 'status', L.task], ['Publish date', 'date'], ['Notes', 'text']], groups: [['Ideas from projects', '#df2f4a'], ['Waiting for approval', '#fdab3d'], ['Ready to publish', '#579bfc'], ['Published', '#00c875']], views: STD_VIEWS, desc: 'Receives items automatically when the wrap-up or portfolio tasks of a project are done.' },
  { key: 'content-tpl', name: 'Content Calendar Template', term: 'post', cols: [['Person', 'people'], ['Channel', 'status', { Website: '#007eb5', Newsletter: '#9d50dd', Social: '#ff5ac4', Video: '#df2f4a' }], ['Status', 'status', L.task], ['Publish date', 'date']], groups: [['Planned', '#fdab3d'], ['Published', '#00c875']], views: [{ n: 'Main table', t: 'table' }, { n: 'Calendar', t: 'cal', col: 'Publish date' }], meta: { template: 'content' } },
];

// Special pages living in the tree like boards (kind = 'page').
const PAGES: Record<string, string> = { 'pg-archive': 'Archive' };

// Workspaces -> folders -> board keys. '' = no folder heading.
const TREE: Record<string, [string, string[]][]> = {
  projects: [['', ['register']], ['Schedules', []], ['Active projects', []], ['Internal projects', []]],
  team: [['', ['tasks', 'hub', 'timeoff']]],
  sales: [['CRM', ['crm-leads', 'crm-opp', 'wins', 'losts']], ['Clients', ['clients', 'contacts']]],
  finance: [['Payments', ['allpay', 'finpay', 'expenses']], ['Reports', ['cashflow']]],
  marketing: [['', ['publishing', 'content-tpl']]],
  archive: [['', ['pg-archive']]],
};

const KIND: Record<string, string> = { num: 'numbers', check: 'checkbox', long: 'long_text', relation: 'board_relation' };
export const engineType = (kind: string) => KIND[kind] ?? kind;

/** Column settings in the engine's format from a column definition above. */
export function colSettings(kind: string, x: any): any {
  const tint = x?.color && typeof x.color === 'string' && (kind === 'num' || kind === 'formula') ? { color: x.color } : {};
  switch (kind) {
    case 'status': return { labels: Object.entries(x ?? DEFAULT_LABELS).map(([label, color], id) => ({ id, label, color })) };
    case 'dropdown': return { options: (x ?? []).map((label: string, id: number) => ({ id, label })) };
    case 'num': return { unit: x?.u ?? '', unit_after: !!x?.r, summary: x?.sum ? 'sum' : '', ...tint };
    case 'formula': return { formula: x?.f ?? '', unit: x?.u ?? '', unit_after: !!x?.r, summary: x?.sum ? 'sum' : '', ...tint };
    case 'button': return { label: String(x ?? 'Click') };
    case 'relation': return { board_key: x };
    case 'check': return { default: !!x?.def };
    default: return {};
  }
}

export function insertBoard(db: DB, wsId: number, folderId: number | null, pos: number, d: BoardDef, extraMeta: any = {}) {
  const r = db.prepare('INSERT INTO boards (workspace_id, folder_id, key, name, position, description, term, views, automations, meta) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(wsId, folderId, d.key, d.name, pos, d.desc ?? '', d.term ?? 'item', JSON.stringify(d.views ?? STD_VIEWS), JSON.stringify(d.autos ?? []), JSON.stringify({ ...(d.meta ?? {}), ...extraMeta }));
  const id = Number(r.lastInsertRowid);
  d.groups.forEach(([n, c], i) => db.prepare('INSERT INTO groups (board_id, name, color, position) VALUES (?, ?, ?, ?)').run(id, n, c, i));
  d.cols.forEach(([t, k, x], i) => db.prepare('INSERT INTO columns (board_id, title, type, settings, position) VALUES (?, ?, ?, ?, ?)').run(id, t, engineType(k), JSON.stringify(colSettings(k, x)), i));
  return id;
}

/** Rules of a project board: what is done in "... Wrap-up" or "Portfolio" goes to the Publishing board. */
export function publishingAutos(groups: string[]): Auto[] {
  const out: Auto[] = [];
  const rule = (grp: string, tgrp: string): Auto => ({ s: `When Status changes to Done in "${grp}", move item to Publishing, group "${tgrp}"`, on: 'status', col: 'Status', val: 'Done', grp, act: 'move', to: 'publishing', tgrp, live: true });
  const wrap = groups.find(g => /wrap-?up/i.test(g)), port = groups.find(g => /portfolio/i.test(g));
  if (wrap) out.push(rule(wrap, 'Waiting for approval'));
  if (port) out.push(rule(port, 'Ideas from projects'));
  return out;
}

/** Create the starting folders, boards and pages. Runs once per database: what people delete stays deleted. */
export function seedStructure(db: DB) {
  if (getSetting(db, 'structure_seeded', false)) return;
  const byKey = new Map(BOARDS.map(b => [b.key, b]));
  for (const [wsKey, folders] of Object.entries(TREE)) {
    const ws = db.prepare('SELECT id FROM workspaces WHERE key = ?').get(wsKey) as { id: number };
    folders.forEach(([fname, keys], fi) => {
      const folderId = fname ? Number(db.prepare('INSERT INTO folders (workspace_id, name, position) VALUES (?, ?, ?)').run(ws.id, fname, fi).lastInsertRowid) : null;
      keys.forEach((key, bi) => {
        const pos = fi * 100 + bi;
        if (PAGES[key]) db.prepare("INSERT INTO boards (workspace_id, folder_id, key, name, position, kind, views) VALUES (?, ?, ?, ?, ?, 'page', '[]')").run(ws.id, folderId, key, PAGES[key], pos);
        else insertBoard(db, ws.id, folderId, pos, byKey.get(key)!);
      });
    });
  }
  setSetting(db, 'structure_seeded', true);
}
