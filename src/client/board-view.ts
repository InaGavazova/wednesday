// Board rendering: header, view tabs, Main table, Kanban, Calendar, Gantt, Hub.
import { _, _n } from './i18n.js';
import { plural, CLIP, PIN, avOne, fileHTML, S, isAdmin, esc, href, fd, avs, sel, evalFormula, today, MF, BUB, type Full, type Col, type Item, type View, type Filter } from './state.js';
import { logoHTML } from './brand.js';
import { ganttHTML, span, isClientStep, type GanttRow } from '../shared/gantt.js';

export const TYPE_LABEL: Record<string, string> = {
  status: _('Status'), people: _('People'), text: _('Text'), long_text: _('Long text'), date: _('Date'), timeline: _('Timeline'), numbers: _('Numbers'),
  link: _('Link'), dropdown: _('Dropdown'), checkbox: _('Checkbox'), file: _('Files'), email: _('Email'), formula: _('Formula'), button: _('Button'), board_relation: _('Connect boards'),
  phone: _('Phone'), rating: _('Rating'), tags: _('Tags'), creation_log: _('Creation log'), last_updated: _('Last updated'), item_id: _('Item ID'), progress: _('Progress'), hour: _('Hour'), week: _('Week'), mirror: _('Mirror'), dependency: _('Dependency'),
};
export const ADDABLE = ['status', 'people', 'text', 'long_text', 'date', 'timeline', 'numbers', 'link', 'dropdown', 'checkbox', 'email', 'formula', 'file', 'board_relation', 'mirror', 'dependency', 'phone', 'rating', 'tags', 'hour', 'week', 'progress', 'creation_log', 'last_updated', 'item_id'];

export const labelOf = (c: Col, v: any) => (c.settings.labels ?? []).find((l: any) => l.id === v);
export const optLabel = (c: Col, id: number) => (c.settings.options ?? []).find((o: any) => o.id === id)?.label ?? '';

export function cellValue(F: Full, it: Item, c: Col): any {
  if (c.type === 'formula') {
    return evalFormula(c.settings.formula || '', t => {
      const cc = F.columns.find(x => x.title === t && !x.is_subitem);
      if (!cc) return 0;
      const day = (d: any) => { const s = typeof d === 'object' && d ? d.from : d; return s ? Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 864e5) : 0; };
      if (cc.type === 'creation_log') return day(it.created_at);
      if (cc.type === 'last_updated') return day(it.updated_at);
      if (cc.type === 'date' || cc.type === 'timeline') return day(it.values[cc.id]);
      return Number(cellValue(F, it, cc)) || 0;
    });
  }
  return it.values[c.id];
}
export function numf(c: Col, v: any) {
  if (v == null || v === '') return '';
  const n = (Math.round(+v * 100) / 100).toLocaleString('en-US');
  const u = c.settings.unit || '';
  return c.settings.unit_after ? n + u : u + n;
}
export const valText = (c: Col, v: any): string => {
  if (v == null) return '';
  switch (c.type) {
    case 'status': return labelOf(c, v)?.label ?? '';
    case 'dropdown': return (v as number[]).map(i => optLabel(c, i)).join(' ');
    case 'people': return (v as number[]).map(i => S.users.find(u => u.id === i)?.name ?? '').join(' ');
    case 'link': return v.url + ' ' + (v.text || '');
    case 'timeline': return `${v.from} ${v.to}`;
    case 'tags': return (v as string[]).map(x => '#' + x).join(' ');
    case 'board_relation': case 'dependency': return (v as number[]).map(i => S.board?.linked?.[i]?.name ?? '').join(' ');
    default: return typeof v === 'object' ? '' : String(v);
  }
};

// Week column: stored as the first day of the week
function weekText(v: string) {
  const d = new Date(v + 'T12:00:00Z'), e = new Date(d); e.setUTCDate(d.getUTCDate() + 6);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 3)), y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const w = 1 + Math.round(((t.getTime() - y0.getTime()) / 864e5 - 3 + ((y0.getUTCDay() + 6) % 7)) / 7);
  return `<b>W${w}</b> <small>${fd(v)} - ${fd(e.toISOString().slice(0, 10))}</small>`;
}
// Progress column: share of the item's status columns that are in a done-like label
const DONE_RX = /done|won|paid|approved|finished|completed/i;
export function progressOf(F: Full, it: Item) {
  const st = F.columns.filter(c => c.type === 'status' && (!c.settings.progress_cols || c.settings.progress_cols.includes(c.id)));
  if (!st.length) return 0;
  return Math.round(100 * st.filter(c => DONE_RX.test(labelOf(c, it.values[c.id])?.label ?? '')).length / st.length);
}

/** The full value of a cell, for its tooltip: cells are one line and cut with "…". */
export function cellTip(F: Full, it: Item, c: Col): string {
  const v = cellValue(F, it, c);
  if (v == null || v === '') return '';
  const list = (xs: string[]) => xs.filter(Boolean).join(', ');
  switch (c.type) {
    case 'numbers': return numf(c, v);
    case 'people': return list((v as number[]).map(i => S.users.find(u => u.id === i)?.name ?? ''));
    case 'dropdown': return list((v as number[]).map(i => optLabel(c, i)));
    case 'tags': return list((v as string[]).map(x => '#' + x));
    case 'file': return list((v as any[]).map(f => f.name));
    case 'board_relation': case 'dependency': return list((v as number[]).map(i => F.linked?.[i]?.name ?? ''));
    case 'link': return v.text && v.text !== v.url ? `${v.text} (${v.url})` : v.url;
    case 'date': return fd(v);
    case 'timeline': return fd(v.from) + (v.to !== v.from ? ' - ' + fd(v.to) : '');
    case 'week': return weekText(v);
    case 'button': case 'checkbox': case 'rating': case 'progress': case 'item_id': return '';
    default: return typeof v === 'object' ? '' : String(v);
  }
}
function cell(F: Full, it: Item, c: Col, ed: boolean) {
  const h = cellHTML(F, it, c, ed), open = h.slice(0, h.indexOf('>'));
  if (/ title="/.test(open)) return h; // status, formula, mirror and the logs set their own
  const tip = cellTip(F, it, c);
  return tip ? h.replace('<td ', `<td title="${esc(tip)}" `) : h;
}
function cellHTML(F: Full, it: Item, c: Col, ed: boolean) {
  const v = cellValue(F, it, c), d = `data-c="${c.id}"`;
  switch (c.type) {
    case 'status': { const l = labelOf(c, v); return `<td class="st" ${ed ? 'data-a="st"' : ''} ${d} title="${esc(l?.label ?? '')}" style="background:${esc(l ? l.color : '#c4c4c4')}">${esc(l?.label ?? '')}</td>`; }
    case 'people': return `<td class="ed" ${ed ? 'data-a="pp"' : ''} ${d}>${avs(v)}</td>`;
    case 'date': return `<td class="ed" ${ed ? 'data-a="dt"' : ''} ${d}>${fd(v)}</td>`;
    case 'timeline': return `<td class="ed" ${ed ? 'data-a="tl"' : ''} ${d}>${v ? `<span class="tl">${fd(v.from)}${v.to !== v.from ? ' - ' + fd(v.to) : ''}</span>` : ''}</td>`;
    case 'numbers': return `<td ${d}><span ${ed ? 'contenteditable="plaintext-only"' : ''} data-f="num">${esc(numf(c, v))}</span></td>`;
    case 'formula': return `<td ${d} title="${_('{v} (formula: {formula})', { v: esc(numf(c, v)), formula: esc(c.settings.formula) })}">${esc(numf(c, v))}</td>`;
    case 'checkbox': return `<td class="ed" ${ed ? 'data-a="ck"' : ''} ${d}><span class="bx ${v ? 'on' : ''}"></span></td>`;
    case 'dropdown': return `<td class="ed" ${ed ? 'data-a="dd"' : ''} ${d}>${(v || []).map((x: number) => `<span class="chip gpill">${esc(optLabel(c, x))}</span>`).join('')}</td>`;
    case 'button': return `<td ${d}><button class="cb" data-a="btn" ${d} ${ed ? '' : 'disabled'}>${esc(c.settings.label)}</button></td>`;
    case 'link': return `<td class="ed" ${ed ? 'data-a="lnk"' : ''} ${d}>${v ? `<a href="${href(v.url)}" target="_blank" rel="noopener">${esc(v.text || _('Open'))}</a>` : ''}</td>`;
    case 'board_relation': case 'dependency': return `<td class="ed" ${ed ? 'data-a="rel"' : ''} ${d}>${(v || []).map((x: number) => { const l = F.linked?.[x]; return l ? `<a class="chip rel" href="#b${l.board_id}" title="${_('Open the board')}">${c.type === 'dependency' ? '⧉ ' : '↗ '}${esc(l.name)}</a>` : ''; }).join('')}</td>`;
    case 'mirror': return `<td ${d} title="${_('{v} (mirror of {col})', { v: esc(typeof v === 'number' ? numf(c, v) : v ?? ''), col: esc(c.settings.col ?? '') })}">${typeof v === 'number' ? esc(numf(c, v)) : esc(v ?? '')}</td>`;
    case 'file': return `<td class="ed" ${ed ? 'data-a="file"' : ''} ${d}>${(v || []).map((f: any) => `<a class="chip" href="${href(f.url)}" target="_blank" rel="noopener">${esc(f.name)}</a>`).join('')}</td>`;
    case 'phone': return `<td ${d} style="text-align:left"><span ${ed ? 'contenteditable="plaintext-only"' : ''} data-f="txt">${esc(v ?? '')}</span>${v ? ` <a href="tel:${esc(String(v).replace(/[^+\d]/g, ''))}" title="${_('Call')}" aria-label="${_('Call')}">📞</a>` : ''}</td>`;
    case 'rating': return `<td ${d} class="rate">${[1, 2, 3, 4, 5].map(n => `<button class="star ${n <= (v || 0) ? 'on' : ''}" ${ed ? `data-a="rate" ${d} data-n="${n}"` : 'disabled'} aria-label="${_n(n, '{n} star', '{n} stars')}">★</button>`).join('')}</td>`;
    case 'tags': return `<td class="ed" ${ed ? 'data-a="tags"' : ''} ${d}>${(v || []).map((x: string) => `<span class="chip tag">#${esc(x)}</span>`).join('')}</td>`;
    case 'hour': return `<td class="ed" ${ed ? 'data-a="hour"' : ''} ${d}>${esc(v ?? '')}</td>`;
    case 'week': return `<td class="ed" ${ed ? 'data-a="dt"' : ''} ${d}>${v ? weekText(v) : ''}</td>`;
    case 'item_id': return `<td ${d}><small>${it.id}</small></td>`;
    case 'creation_log': return `<td ${d} title="${esc(it.created_at ?? '')}">${it.created_by ? avs([it.created_by]) : ''} <small>${fd((it.created_at ?? '').slice(0, 10))}</small></td>`;
    case 'last_updated': return `<td ${d} title="${esc(it.updated_at ?? '')}"><small>${fd((it.updated_at ?? '').slice(0, 10))}</small></td>`;
    case 'progress': { const p = progressOf(F, it); return `<td ${d}><span class="prog"><i style="width:${p}%"></i></span><small>${p}%</small></td>`; }
    default: return `<td ${d} style="text-align:left"><span ${/\n/.test(String(v ?? '')) ? 'class="ml"' : ''} ${ed ? 'contenteditable="plaintext-only"' : ''} data-f="txt">${esc(v ?? '')}</span></td>`;
  }
}

const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export function filterText(f: Filter): string | null {
  return ({ empty: _('is empty'), not_empty: _('is not empty'), contains: `${_('contains')} "${f.val}"`, not_contains: `${_('does not contain')} "${f.val}"`, eq: `= ${f.val}`, neq: `≠ ${f.val}`, gt: `> ${f.val}`, lt: `< ${f.val}`,
    today: _('is today'), this_week: _('is this week'), overdue: _('is overdue'), before: `${_('is before')} ${fd(String(f.val))}`, after: `${_('is after')} ${fd(String(f.val))}`, between: _('is between {from} and {to}', { from: fd(String(f.val).split('|')[0]), to: fd(String(f.val).split('|')[1] ?? '') }), checked: _('is checked'), unchecked: _('is not checked') } as Record<string, string>)[f.op] ?? null;
}

// header titles centred, the ⋮ menu outside the centring, columns resizable by dragging the right edge.
function thCol(c: Col, ed: boolean) {
  return `<th class="hc ${ed ? 'cdrag' : ''}" data-cw="${c.id}"><span class="ht" ${ed ? 'contenteditable="plaintext-only"' : ''} data-f="col" data-c="${c.id}" title="${esc(c.title)}">${esc(c.title)}</span>${ed ? `<button class="more" data-a="colm" data-c="${c.id}" aria-label="${_('Column menu')}">⋮</button><span class="rz" data-rz="${c.id}" title="${_('Drag to resize')}" aria-hidden="true"></span>` : ''}</th>`;
}
/** one set of column widths per board, so every group lines up . Widths are CSS variables on #bv:
 *  --c<id> per column, --nw the item column, --snw the subitem name column; a drag changes one variable and all groups follow. */
export const NAME_W = 340;
function cols4(cols: Col[], sub = false) {
  const n = sub ? 'var(--snw)' : 'var(--nw)';
  return { style: `width:${sub ? '' : 'max(100%,'}calc(${[n, '44px', ...cols.map(c => `var(--c${c.id})`), '40px'].join(' + ')})${sub ? '' : ')'}`,
    group: `<colgroup><col style="width:${n}"><col style="width:44px">${cols.map(c => `<col style="width:var(--c${c.id})">`).join('')}<col></colgroup>` }; // the last one takes the free space
}
let mctx: CanvasRenderingContext2D | null = null;
const textW = (t: string, font: string) => { mctx ??= document.createElement('canvas').getContext('2d')!; mctx.font = `${font} ${getComputedStyle(document.body).fontFamily}`; return mctx.measureText(t).width; };
/** 140 = nobody resized the column. Status and dropdown columns then fit their longest label (140 to 220px); a dragged width always wins. */
export function colW(c: Col) {
  if (c.width && c.width !== 140) return c.width;
  const chip = c.type === 'dropdown', ls: string[] = (chip ? c.settings?.options : c.type === 'status' ? c.settings?.labels : null)?.map((l: any) => String(l.label ?? '')) ?? [];
  const longest = Math.max(0, ...ls.map(l => textW(l, chip ? '400 12px' : '500 13.5px')));
  return Math.min(220, Math.max(140, Math.ceil(longest) + (chip ? 24 + 22 : 24))); // a dropdown value also has its chip's own padding
}
const nameRz = (ed: boolean, k: 'name_width' | 'sub_name_width') => ed ? `<span class="rz" data-rz="${k}" title="${_('Drag to resize')}" aria-hidden="true"></span>` : '';
export function colWidthCSS(F: Full) {
  // a column colour, a pale tint on the cells and a stronger one on the header
  const tint = F.columns.filter(c => /^#[0-9a-f]{6}$/i.test(c.settings?.color ?? '')).map(c => `#bv th[data-cw="${c.id}"]{background:${c.settings.color}40}#bv td[data-c="${c.id}"]{background:${c.settings.color}1a}`).join('');
  const nw = F.board.meta?.name_width || NAME_W, sw = F.board.meta?.sub_name_width || NAME_W;
  return tint + `#bv{--nw:${nw}px;--snw:${sw}px;${F.columns.map(c => `--c${c.id}:${colW(c)}px`).join(';')}}`
    + `@media(max-width:700px){#bv{--nw:min(${nw}px,55vw);--snw:min(${sw}px,55vw)}}`; // the pinned item column must not cover a phone screen
}

// person filter: a People column with them, or a people-like dropdown with their first name
// "+ V2" next to a stage adds "<Stage> V2" and "Client Review and Adjustments" under the stage's rows; then V3
/** "+ V2" on every stage row of every project board (Projects workspace, not schedules) and of project templates */
const v2Board = (F: Full) => !!F.board.meta?.project || (S.tree.find(w => w.id === F.board.workspace_id)?.key === 'projects' && !F.board.key);
const isStage = (n: string) => !/client review|confirmation|^project name$|presentation|license|source files/i.test(n);
const stageBase = (n: string) => n.replace(/\s+V\d+\s*$/i, '').trim();
function nextV(F: Full, it: Item) {
  const base = stageBase(it.name).toLowerCase();
  const vs = F.items.filter(i => i.group_id === it.group_id && !i.parent_id).map(i => /\s+V(\d+)\s*$/i.exec(i.name) && stageBase(i.name).toLowerCase() === base ? Number(/\s+V(\d+)\s*$/i.exec(i.name)![1]) : 1);
  return Math.max(1, ...vs) + 1;
}

function personIn(F: Full, it: Item, uid: number) {
  const u = S.users.find(x => x.id === uid);
  const fn = (u?.name ?? '').split(' ')[0].toLowerCase();
  const near = (l: string) => { const a = l.toLowerCase().trim(); return !!fn && (a === fn || (a.length >= 3 && fn.length >= 3 && (a.startsWith(fn.slice(0, 3)) && fn.startsWith(a.slice(0, 3))))); };
  return F.columns.some(c => (c.type === 'people' && (it.values[c.id] || []).includes(uid))
    || (c.type === 'dropdown' && /person|people|owner|assignee/i.test(c.title) && (it.values[c.id] || []).some((o: number) => near(optLabel(c, o) ?? ''))));
}

function passFilter(F: Full, it: Item, f: Filter): boolean {
  if (f.op === 'group') { const sub = f.sub ?? []; return !sub.length || (f.mode === 'or' ? sub.some(x => passFilter(F, it, x)) : sub.every(x => passFilter(F, it, x))); }
  const c = F.columns.find(x => x.id === f.col);
  if (!c) return true;
  const v = cellValue(F, it, c);
  const empty = v == null || v === '' || (Array.isArray(v) && !v.length);
  switch (f.op) {
    case 'empty': return empty;
    case 'not_empty': return !empty;
    case 'contains': return valText(c, v).toLowerCase().includes(String(f.val ?? '').toLowerCase());
    case 'not_contains': return !valText(c, v).toLowerCase().includes(String(f.val ?? '').toLowerCase());
    case 'eq': case 'neq': case 'gt': case 'lt': {
      if (empty) return f.op === 'neq';
      const n = Number(v), x = Number(f.val);
      return f.op === 'eq' ? n === x : f.op === 'neq' ? n !== x : f.op === 'gt' ? n > x : n < x;
    }
    case 'checked': return !!v;
    case 'unchecked': return !v;
    case 'today': case 'this_week': case 'overdue': case 'before': case 'after': case 'between': {
      if (empty) return false;
      const from: string = typeof v === 'string' ? v : v.from, to: string = typeof v === 'string' ? (c.type === 'week' ? addDays(v, 6) : v) : v.to;
      const t = today();
      if (f.op === 'today') return from <= t && t <= to;
      if (f.op === 'this_week') { const d = new Date(t + 'T12:00:00Z'); const mon = addDays(t, -((d.getUTCDay() + 6) % 7)); return from <= addDays(mon, 6) && to >= mon; }
      if (f.op === 'overdue') return to < t && !DONE_RX.test(F.columns.filter(x => x.type === 'status').map(x => labelOf(x, it.values[x.id])?.label ?? '').join(' '));
      if (f.op === 'between') { const [a, b] = String(f.val).split('|'); return from <= b && to >= a; }
      return f.op === 'before' ? to < String(f.val) : from > String(f.val);
    }
    case 'is': case 'is_not': {
      const hit = Array.isArray(v) ? v.includes(f.val) : v === f.val;
      return f.op === 'is' ? hit : !hit;
    }
  }
}

export function match(F: Full, it: Item, v: View) {
  if ((S.fresh[it.id] ?? 0) > Date.now() - 60_000) return true;
  if (v.month) {
    const c = F.columns.find(x => x.title === v.col);
    const val = c ? it.values[c.id] : null;
    const d = val && typeof val === 'object' ? val.from : val;
    if (!String(d || '').startsWith(v.month)) return false;
  }
  const fl = v.filters ?? [];
  if (fl.length && (v.fmode === 'or' ? !fl.some(f => passFilter(F, it, f)) : !fl.every(f => passFilter(F, it, f)))) return false;
  if (S.q) {
    const txt = (it.name + ' ' + F.columns.map(c => valText(c, cellValue(F, it, c))).join(' ')).toLowerCase();
    if (!txt.includes(S.q.toLowerCase())) return false;
  }
  if (S.person && !personIn(F, it, S.person)) return false;
  return true;
}

// pin a view per board; the pinned view opens first.
// the pin is stored by view name, so a new month view added in front does not move it
export const pinIdx = (F: Full) => { const p = F.board.meta?.pin; if (p == null) return -1; const i = typeof p === 'number' ? p : F.board.views.findIndex(v => v.n === p); return i < F.board.views.length ? i : -1; };
export const viewIdx = (F: Full) => Math.max(0, Math.min(S.view[F.board.id] ?? Math.max(0, pinIdx(F)), F.board.views.length - 1));
export const curView = (F: Full) => F.board.views[viewIdx(F)] ?? { n: 'Main table', t: 'table' as const };

// Hub view (Knowledge Hub): sections of cards, anyone can add an entry with a link and a note.
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const isImg = (u: string) => /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(u);
// The look:
// big quick search + Add, "Library categories" panel with counts, stats cards, 2-column cards.
const FOLDER = '<svg class="lic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg>';
const OPEN = '<svg class="lic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
function hubV(F: Full, v: View, ed: boolean) {
  const canAdd = ed || !!F.board.meta?.open_add;
  const link = F.columns.find(c => c.type === 'link'), notes = F.columns.find(c => c.type === 'long_text' || (c.type === 'text' && /note/i.test(c.title)));
  const who = F.columns.find(c => c.type === 'people'), fcol = F.columns.find(c => c.type === 'file' && !c.is_subitem);
  const all = F.items.filter(it => !it.parent_id);
  const cat = S.keep.hubcat && F.groups.some(g => g.id === S.keep.hubcat) ? S.keep.hubcat as number : 0;
  const shown = all.filter(it => (!cat || it.group_id === cat) && match(F, it, v));
  const count = (gid: number) => all.filter(i => i.group_id === gid).length;
  const top = [...F.groups].sort((x, y) => count(y.id) - count(x.id))[0];
  const gOf = (it: Item) => F.groups.find(g => g.id === it.group_id);
  let h = `<div class="lib">
    <div class="libbar"><input type="search" id="q" class="libq" placeholder="${_('Quick search (a title, a note or a name)...')}" value="${esc(S.q)}" aria-label="${_('Quick search')}">
      ${canAdd ? `<button class="btn libadd" data-a="hubadd" data-g="${cat || F.groups[0]?.id}">+ ${_('Add')}</button>` : ''}</div>
    <div class="libgrid"><aside class="libcats" aria-label="${_('Library categories')}"><h4>${_('Library categories')}</h4>
      <button class="libcat ${cat ? '' : 'on'}" data-a="hubcat" data-g="0"><span class="hash">#</span><span class="n">${_('All')}</span><small>${all.length}</small></button>
      ${F.groups.map(g => `<button class="libcat ${cat === g.id ? 'on' : ''}" data-a="hubcat" data-g="${g.id}" style="--gc:${esc(g.color)}"><span class="fi">${FOLDER}</span><span class="n">${esc(g.name)}</span><small>${count(g.id)}</small></button>`).join('')}
    </aside><div class="libmain">
      <div class="libstats"><div class="stat"><b data-testid="lib-total">${all.length}</b><span>${_('Total materials')}</span></div>
        <div class="stat"><b>${F.groups.length}</b><span>${_('Categories')}</span></div>
        <div class="stat topc"><span>${_('Top category')}</span><b class="tn">${esc(top?.name ?? '')}</b><small class="chip">${_n(top ? count(top.id) : 0, '{n} item', '{n} items')}</small></div></div>
      <h3 class="libh"><span>${esc(cat ? F.groups.find(g => g.id === cat)!.name : _('All'))}</span><small class="chip" data-testid="lib-count">${_n(shown.length, '{n} item', '{n} items')}</small></h3>
      <div class="libcards">`;
  h += shown.map(it => {
    const url = link ? it.values[link.id]?.url ?? '' : '', note = notes ? String(it.values[notes.id] ?? '') : '', g = gOf(it);
    const mine = ed || it.created_by === S.me?.id;
    const person = (who && it.values[who.id]?.[0]) || it.created_by;
    const pn = S.users.find(u => u.id === person)?.name ?? '';
    const nf = fcol ? (it.values[fcol.id] ?? []).length : 0;
    // a guide hub with pictures: the first attached image (or an image link) as a thumbnail
    const imgf = (fcol ? (it.values[fcol.id] ?? []) : []).find((f: any) => /\.(png|jpe?g|gif|webp|svg)$/i.test(f.name ?? '') || /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(f.url ?? ''));
    const thumb = imgf?.url ?? (isImg(url) ? url : '');
    return `<article class="lcard ${thumb ? 'hasimg' : ''}" data-i="${it.id}" data-a="hubview" tabindex="0" role="button" aria-label="${_('Open {name}', { name: esc(it.name) })}" style="--gc:${esc(g?.color ?? 'var(--accent)')}">${thumb ? `<img class="lthumb" src="${esc(thumb)}" alt="" loading="lazy">` : ''}
      <div class="lc1"><span class="chip cat">${esc(g?.name ?? '')}</span><span class="sp"></span>${mine ? `<button class="ub" data-a="hubedit" aria-label="${_('Edit entry')}" title="${_('Edit')}">✎</button>` : ''}${url ? `<a class="op" href="${href(url)}" target="_blank" rel="noopener" aria-label="${_('Open link')}" title="${esc(host(url))}">${OPEN}</a>` : ''}</div>
      <b class="lt">${esc(it.name)}</b>${note ? `<p>${esc(note.length > 140 ? note.slice(0, 137) + '...' : note)}</p>` : ''}
      ${nf ? `<small class="lu">${CLIP}${_n(nf, '{n} file', '{n} files')}</small>` : ''}<small class="lu">🕓 ${_('Last updated: {date}', { date: fd((it.updated_at ?? it.created_at ?? '').slice(0, 10)) })}</small>
      <footer>${person ? avs([person]) : ''}<span>${esc(pn)}</span><span class="sp"></span><button class="ub" data-a="upd" aria-label="${_('Open updates')}">${BUB}</button></footer></article>`;
  }).join('') || `<p class="desc">${_('Nothing here yet. Add the first one.')}</p>`;
  h += '</div></div></div></div>';
  // a card opens to show everything in it
  const open = S.keep.hubview ? all.find(i => i.id === S.keep.hubview) : undefined;
  if (open) {
    const url = link ? open.values[link.id]?.url ?? '' : '', note = notes ? String(open.values[notes.id] ?? '') : '', g = gOf(open);
    const person = (who && open.values[who.id]?.[0]) || open.created_by, files: any[] = fcol ? open.values[fcol.id] ?? [] : [];
    const mine = ed || open.created_by === S.me?.id;
    h += `<div class="hubov" data-a="hubclose"><div class="hubdlg card" role="dialog" aria-modal="true" aria-label="${esc(open.name)}" data-i="${open.id}" style="--gc:${esc(g?.color ?? 'var(--accent)')}">
      <div class="lc1"><span class="chip cat">${esc(g?.name ?? '')}</span><span class="sp"></span>${mine ? `<button class="cb" data-a="hubedit">${_('Edit')}</button>` : ''}<button class="cb" data-a="hubclose" aria-label="${_('Close')}">✕</button></div>
      <h2>${esc(open.name)}</h2>
      ${url ? `<p><a class="btn g" href="${href(url)}" target="_blank" rel="noopener">${OPEN} ${_('Open {link}', { link: esc(host(url) || 'link') })}</a></p>${isImg(url) ? `<img class="hubimg" src="${esc(url)}" alt="">` : ''}` : ''}
      ${note ? `<h5>${_('Why this is useful')}</h5><p class="hubnote">${esc(note).replace(/\n/g, '<br>')}</p>` : ''}
      ${files.length ? `<h5>${_('Files')}</h5><div>${files.map(f => { const id = /\/api\/files\/([a-f0-9]{32}(?:\.[a-z0-9]{1,8})?)/.exec(f.url)?.[1]; return id ? fileHTML(id, esc(f.name)) : `<a class="att" href="${href(f.url)}" target="_blank" rel="noopener">${CLIP}${esc(f.name)}</a>`; }).join(' ')}</div>` : ''}
      <footer>${person ? avs([person]) : ''}<span>${esc(S.users.find(u => u.id === person)?.name ?? '')}</span><span class="sp"></span><small>${fd((open.updated_at ?? open.created_at ?? '').slice(0, 10))}</small><button class="ub" data-a="upd" aria-label="${_('Open updates')}">${BUB}</button></footer>
    </div></div>`;
  }
  return h;
}

export function boardHTML(F: Full) {
  const b = F.board, ed = b.level === 'edit', vi = viewIdx(F), v = curView(F);
  const proj = b.meta?.project;
  let h = (b as any).archived ? `<p class="archbar">${_('📦 This project is archived.')}${isAdmin() ? ` <button class="btn y" data-a="unarch" data-id="${b.id}">${_('Restore')}</button>` : ''} <button class="btn g" data-a="go" data-id="pg-archive">${_('Back to Archive')}</button></p>` : '';
  h += `<div class="hd"><div style="flex:1;min-width:0"><h1><span ${ed ? 'contenteditable="plaintext-only"' : ''} data-f="bname">${esc(b.name)}</span><button class="binfo" data-a="binfo" aria-label="${_('Board description and info')}" title="${_('Board description and info')}">${TB.chev}</button></h1></div>
    ${b.level === 'view' ? `<span class="pill">${_('View only')}</span>` : ''}
    ${proj && ed ? `<button class="btn g" data-a="parchive">${_('Move to archive')}</button>` : ''}</div>`;
  if (proj) h += projCard(F);
  const pin = pinIdx(F);
  // every view tab has a ⋯ menu on hover (Pin / Unpin, Rename, Delete)
  h += '<div class="tabs" role="tablist">' + b.views.map((x, i) => `<span class="tabw" data-vi="${i}" ${ed ? 'draggable="true"' : ''}><button class="tab ${i === vi ? 'on' : ''}" data-a="view" data-i="${i}">${i === pin && b.views.length > 1 ? `<span class="pinned" title="${_('Opens first')}">${PIN}</span>` : ''}${esc(x.n)}</button>${ed ? `<button class="tabm" data-a="vmenu" data-i="${i}" aria-label="${_('View menu for {n}', { n: esc(x.n) })}">⋯</button>` : ''}</span>`).join('')
    + (ed ? `<button class="tab add" data-a="vadd" title="${_('Add view')}" aria-label="${_('Add view')}">+</button>` : '') + '</div>';
  if (v.t !== 'gantt' && v.t !== 'hub') h += toolsHTML(F, v, ed);
  // board search is always there, on every board and view (Ctrl/Cmd+F focuses it)
  else if (v.t === 'gantt') h += `<div class="tools tb2"><label class="tbs">${TB.search}<input type="search" id="q" placeholder="${_('Search')}" value="${esc(S.q)}" aria-label="${_('Search this board')}"></label></div>`;
  h += `<style id="colw">${colWidthCSS(F)}</style>`;
  h += '<div id="bv">' + ({ table: tableV, kanban: kanV, cal: calV, gantt: ganV, hub: hubV } as const)[v.t](F, v, ed) + '</div>';
  // bulk actions for selected rows
  const nsel = F.items.filter(i => S.sel.has(i.id)).length;
  if (ed && v.t === 'table' && nsel) h += `<div class="bulkbar" role="toolbar" aria-label="${_('Selected items')}"><b>${_('{n} selected', { n: nsel })}</b><button data-a="bsgrp">${_('Move to group')}</button><button data-a="bsbrd">${_('Move to board')}</button><button data-a="bsarch">${_('Archive')}</button><button class="dng" data-a="bsdel">${_('Delete')}</button><button class="x" data-a="bsx" aria-label="${_('Clear selection')}">✕</button></div>`;
  return h;
}

const ic = (d: string) => `<svg class="lic" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
/** the description is hidden; the chevron by the title opens it with the board info  */
export function boardInfoHTML(F: Full) {
  const b = F.board, ed = b.level === 'edit';
  const who = (id?: number | null) => S.users.find(u => u.id === id);
  const person = (id?: number | null) => { const u = who(id); return u ? `${avOne(u)}<span>${esc(u.name)}</span>` : ''; };
  const made = b.created_at ? `${fd(b.created_at.slice(0, 10))}, ${b.created_at.slice(0, 4)}` : '';
  return `<div class="bdin" role="dialog" aria-label="${_('Board info')}"><h2>${esc(b.name)}</h2>
    <p class="desc ph" ${ed ? 'contenteditable="plaintext-only"' : ''} data-f="bdesc" data-ph="${ed ? _('Add a board description') : _('No description')}">${esc(b.description)}</p>
    <button class="lnkb bmore" data-a="bmore" hidden>${_('See more')}</button>
    <hr><h3>${_('Board info')}</h3>
    <dl><dt>${_('Owner')}</dt><dd data-testid="binfo-owner">${person(b.owner_id) || _('Not set')}</dd>
    <dt>${who(b.created_by) ? _("Created by") : _("Created")}</dt><dd data-testid="binfo-created">${person(b.created_by)}<small>${esc(made)}</small></dd></dl></div>`;
}
export const TB = {
  search: ic('<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/>'),
  filter: ic('<path d="M2 3h12l-4.5 5.5V13l-3-1.5V8.5z"/>'),
  sort: ic('<path d="M5 3.5v9M3 10.5l2 2 2-2M11 12.5v-9M9 5.5l2-2 2 2"/>'),
  group: ic('<rect x="2" y="2.5" width="12" height="4" rx="1"/><rect x="2" y="9.5" width="12" height="4" rx="1"/>'),
  eye: ic('<path d="M1.75 8C3.2 5.2 5.3 3.75 8 3.75S12.8 5.2 14.25 8C12.8 10.8 10.7 12.25 8 12.25S3.2 10.8 1.75 8z"/><circle cx="8" cy="8" r="2"/>'),
  chev: ic('<path d="M4 6l4 4 4-4"/>'),
};
function toolsHTML(F: Full, v: View, ed: boolean) {
  const fl = v.filters ?? [];
  const chip = (f: Filter, i: number) => {
    if (f.op === 'group') return `<span class="fchip">${_('Group of {n} ({all})', { n: (f.sub ?? []).length, all: f.mode === 'or' ? 'any' : 'all' })}<button data-a="fdel" data-i="${i}" aria-label="${_('Remove filter')}">✕</button></span>`;
    const c = F.columns.find(x => x.id === f.col);
    if (!c) return '';
    const val = filterText(f) ?? `${f.op === 'is' ? 'is' : 'is not'} ${c.type === 'status' ? labelOf(c, f.val)?.label : c.type === 'people' ? S.users.find(u => u.id === f.val)?.name : c.type === 'dropdown' ? optLabel(c, f.val) : f.val}`;
    return `<span class="fchip">${esc(c.title)} ${esc(val)}<button data-a="fdel" data-i="${i}" aria-label="${_('Remove filter')}">✕</button></span>`;
  };
  const isT = v.t === 'table';
  return `<div class="tools tb2">${ed ? `<span class="split"><button class="btn" data-a="new">${_('New {term}', { term: esc(F.board.term) })}</button><button class="btn spl" data-a="newmenu" aria-label="${_('More ways to add')}">${TB.chev}</button></span>` : ''}
    <label class="tbs">${TB.search}<input type="search" id="q" placeholder="${_('Search')}" value="${esc(S.q)}" aria-label="${_('Search this board')}"></label>
    ${sel([['0', _('Person')], ...S.users.filter(u => u.active !== 0).map(u => [String(u.id), u.name] as [string, string])], String(S.person), x => { S.person = Number(x); }, { aria: _('Filter by person'), ph: _('Person'), cls: 'tbp' })}
    ${personButtons(F, ed)}
    <span class="split tbf ${fl.length ? 'on' : ''}"><button class="tb" data-a="fadd">${TB.filter}${_('Filter')}${fl.length ? ` / ${fl.length}` : ''}</button><button class="tb spl" data-a="fquick" aria-label="${_('Quick filters and saved filters')}">${TB.chev}</button></span>
    ${isT ? `<button class="tb ${v.sort ? 'on' : ''}" data-a="vsort">${TB.sort}${_('Sort')}</button><button class="tb ${v.groupBy ? 'on' : ''}" data-a="vgroup">${TB.group}${_('Group by')}${v.groupBy ? ` / ${esc(F.columns.find(c => c.id === v.groupBy)?.title ?? '')}` : ''}</button><button class="tb ${(v.hide ?? []).length ? 'on' : ''}" data-a="vhide">${TB.eye}${_('Hide')}${(v.hide ?? []).length ? ` / ${(v.hide ?? []).length}` : ''}</button>` : ''}
    ${fl.length && ed ? `<button class="cb" data-a="fsave">${_('Save as new view')}</button>` : ''}
    ${ed && F.board.key === 'register' ? `<button class="btn y" data-a="newmonth">${_('Create a new month')}</button>` : ''}
    <span class="fltr">${fl.map((f, i) => (i ? `<button class="fmode" data-a="fmode" title="${_('Switch between all conditions and any condition')}">${v.fmode === 'or' ? 'or' : 'and'}</button>` : '') + chip(f, i)).join('')}</span></div>`;
}

// person buttons per board ; "+ Person" picks from the people list
function personButtons(F: Full, ed: boolean) {
  const ids: number[] = (F.board.meta?.pbtn ?? []).filter((id: number) => S.users.some(u => u.id === id && u.active !== 0));
  return `<span class="pbtns">${ids.map(id => { const u = S.users.find(x => x.id === id)!; return `<button class="pbtn ${S.person === id ? 'on' : ''}" data-a="pbtn" data-u="${id}" title="${_('Show {name}\'s rows', { name: esc(u.name) })}" aria-pressed="${S.person === id}">${avOne(u, 'av sm')}${esc(u.name.split(' ')[0])}</button>${ed ? `<button class="pbx" data-a="pbset" data-u="${id}" aria-label="${_('Remove {name} button', { name: esc(u.name) })}">✕</button>` : ''}`; }).join('')}${ed ? `<button class="cb" data-a="pbadd" aria-label="${_('Add person button')}">+ ${_('Person')}</button>` : ''}</span>`;
}

/** Group by: one bucket per value of the column (status label, person, option, month, checked / not, text), "No value" last */
const GB_TYPES = ['status', 'people', 'dropdown', 'date', 'timeline', 'checkbox', 'text', 'week'];
export const groupByCols = (F: Full) => F.columns.filter(c => !c.is_subitem && GB_TYPES.includes(c.type));
function groupByBuckets(F: Full, c: Col) {
  const map = new Map<string, { g: { id: number; name: string; color: string }; base: Item[]; virt: boolean; ord: number }>();
  const put = (key: string, name: string, color: string, ord: number, it: Item) => {
    if (!map.has(key)) map.set(key, { g: { id: -(map.size + 1), name, color }, base: [], virt: true, ord });
    map.get(key)!.base.push(it);
  };
  for (const it of F.items) {
    if (it.parent_id) continue;
    const x = it.values[c.id];
    if (c.type === 'status') { const ls = c.settings.labels ?? []; const i = ls.findIndex((l: any) => l.id === x); if (i >= 0) put('s' + x, ls[i].label || _('Blank'), ls[i].color, i, it); else put('', _('No value'), '#c4c4c4', 1e9, it); }
    else if (c.type === 'people') { const u = S.users.find(u0 => u0.id === (x ?? [])[0]); if (u) put('p' + u.id, u.name, '#579bfc', 0, it); else put('', _('No value'), '#c4c4c4', 1e9, it); }
    else if (c.type === 'dropdown') { const os = c.settings.options ?? []; const i = os.findIndex((o: any) => o.id === (x ?? [])[0]); if (i >= 0) put('o' + os[i].id, os[i].label, '#9d50dd', i, it); else put('', _('No value'), '#c4c4c4', 1e9, it); }
    else if (c.type === 'date' || c.type === 'timeline' || c.type === 'week') { const d = String(typeof x === 'object' && x ? x.from ?? '' : x ?? ''); if (/^\d{4}-\d{2}/.test(d)) { const [y, m] = d.split('-').map(Number); put(d.slice(0, 7), `${MF[m - 1]} ${y}`, '#3BA3C6', y * 12 + m, it); } else put('', _('No value'), '#c4c4c4', 1e9, it); }
    else if (c.type === 'checkbox') put(x ? 'y' : 'n', x ? _('Checked') : _('Not checked'), x ? '#00c875' : '#c4c4c4', x ? 0 : 1, it);
    else { const tx = String(x ?? '').trim(); if (tx) put('t' + tx.toLowerCase(), tx, '#579bfc', 0, it); else put('', _('No value'), '#c4c4c4', 1e9, it); }
  }
  return [...map.values()].sort((a, b) => a.ord - b.ord || a.g.name.localeCompare(b.g.name));
}
function tableV(F: Full, v: View, ed: boolean) {
  let h = '';
  const flt = !!(v.month || S.q || S.person || (v.filters ?? []).length);
  const cols = F.columns.filter(c => !c.is_subitem && !(v.hide ?? []).includes(c.id));
  const term = F.board.term, W = cols4(cols), scols = F.columns.filter(c => c.is_subitem), SW = cols4(scols, true);
  const sc = v.sort ? F.columns.find(c => c.id === v.sort!.col) : null;
  const skey = (it: Item) => { if (!sc) return ''; const x = cellValue(F, it, sc); if (['numbers', 'formula', 'rating'].includes(sc.type)) return x == null || x === '' ? null : Number(x); if (x && typeof x === 'object' && 'from' in x) return x.from; return valText(sc, x).toLowerCase() || null; };
  // Group by (toolbar): rows are grouped by a column's value instead of the board groups
  const gb = v.groupBy ? F.columns.find(c => c.id === v.groupBy) : undefined;
  const buckets: { g: { id: number; name: string; color: string }; base: Item[]; virt: boolean }[] = gb ? groupByBuckets(F, gb) : F.groups.map(g => ({ g, base: F.items.filter(it => it.group_id === g.id), virt: false }));
  buckets.forEach(({ g, base, virt }) => {
    const ged = ed && !virt;
    let items = base.filter(it => !it.parent_id && match(F, it, v));
    if (sc) { const dir = v.sort!.dir === 'desc' ? -1 : 1; items = items.map(it => [it, skey(it)] as const).sort((a, b) => a[1] == null ? 1 : b[1] == null ? -1 : (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) * dir).map(x => x[0]); }
    if (flt && !items.length) return;
    const cl = S.col[F.board.id + ':' + g.id];
    h += `<section class="grp" style="--gc:${esc(g.color)}" data-g="${g.id}"><h3><button class="tgl" data-a="tg" data-g="${g.id}" aria-label="${_('Collapse or expand group')}">${cl ? '▸' : '▾'}</button>${ged ? `<button class="gsq" data-a="gsq" data-g="${g.id}" style="background:${esc(g.color)}" aria-label="${_('Group colour')}" title="${_('Group colour')}"></button>` : ''}<span ${ged ? 'contenteditable="plaintext-only"' : ''} data-f="grp" data-g="${g.id}">${esc(g.name)}</span><small>${items.length} ${esc(plural(term, items.length))}</small>${ged ? `<button class="more" data-a="gmenu" data-g="${g.id}" aria-label="${_('Group menu')}">⋯</button>` : ''}</h3>`;
    if (!cl) {
      const allSel = ed && items.length > 0 && items.every(i => S.sel.has(i.id));
      h += `<div class="tw"><table class="bt" style="${W.style}">${W.group}<thead><tr><th class="nm">${ged ? `<input type="checkbox" class="rsel" data-a="gsel" data-g="${g.id}" ${allSel ? 'checked' : ''} aria-label="${_('Select all in {name}', { name: esc(g.name) })}">` : ''}${esc(term[0].toUpperCase() + term.slice(1))}${nameRz(ed, 'name_width')}</th><th class="upc" aria-label="${_('Updates')}"></th>${cols.map(c => thCol(c, ed)).join('')}${ed ? `<th class="plus"><button data-a="coladd" aria-label="${_('Add column')}" title="${_('Add column')}">+</button></th>` : '<th class="plus"></th>'}</tr></thead><tbody>`;
      items.forEach(it => {
        const subs = F.items.filter(x => x.parent_id === it.id), open = S.col['sub:' + it.id];
        const st = `<button class="subt ${subs.length ? 'has' : ''}" data-a="subtg" aria-label="${_('Subitems')}" title="${_('Subitems')}">${open ? '▾' : '▸'}${subs.length ? `<small>${subs.length}</small>` : ''}</button>`;
        h += `<tr data-i="${it.id}" class="${S.sel.has(it.id) ? 'selr' : ''}"><td class="nm"><div class="nmw">${ged ? `<span class="rdrag" title="${_('Drag to move')}" aria-hidden="true">⋮⋮</span>` : ''}${ed ? `<input type="checkbox" class="rsel" data-a="rsel" ${S.sel.has(it.id) ? 'checked' : ''} aria-label="${_('Select {name}', { name: esc(it.name) })}">` : ''}${st}<span ${ed ? 'contenteditable="plaintext-only"' : ''} data-f="name" title="${esc(it.name)}">${esc(it.name)}</span>${ed ? `<button class="more" data-a="imenu" aria-label="${_('Item menu')}">⋯</button>` : ''}${ed && v2Board(F) && isStage(it.name) ? `<button class="v2b" data-a="v2" title="${_('Add the next version and a Client Review under this stage')}" aria-label="${_('Add next version of {name}', { name: esc(it.name) })}">+ V${nextV(F, it)}</button>` : ''}</div></td><td class="upc"><button class="ub" data-a="upd" aria-label="${_('Write a new update')}" title="${_('Write a new update')}">${BUB}</button></td>${cols.map(c => cell(F, it, c, ed)).join('')}<td class="plus"></td></tr>`;
        // subitems: a nested table under the item with its own columns
        if (open) h += `<tr class="subrow"><td colspan="${cols.length + 3}"><table class="subtable" data-parent="${it.id}" style="${SW.style}">${SW.group}<thead><tr><th class="nm">${_('Subitem')}${nameRz(ed, 'sub_name_width')}</th><th class="upc" aria-label="${_('Updates')}"></th>${scols.map(c => thCol(c, ed)).join('')}${ed ? `<th class="plus"><button data-a="coladd" data-sub="1" aria-label="${_('Add subitem column')}" title="${_('Add subitem column')}">+</button></th>` : '<th class="plus"></th>'}</tr></thead><tbody>`
          + subs.map(si => `<tr data-i="${si.id}"><td class="nm"><div class="nmw"><span ${ed ? 'contenteditable="plaintext-only"' : ''} data-f="name" title="${esc(si.name)}">${esc(si.name)}</span>${ed ? `<button class="more" data-a="imenu" aria-label="${_('Item menu')}">⋯</button>` : ''}</div></td><td class="upc"><button class="ub" data-a="upd" aria-label="${_('Write a new update')}" title="${_('Write a new update')}">${BUB}</button></td>${scols.map(c => cell(F, si, c, ed)).join('')}<td class="plus"></td></tr>`).join('')
          + (ed ? `<tr class="add"><td class="nm" colspan="${scols.length + 3}"><input type="text" placeholder="+ ${_('Add subitem')}" data-addsub="${it.id}" aria-label="${_('Add subitem to {name}', { name: esc(it.name) })}"></td></tr>` : '')
          + '</tbody></table></td></tr>';
      });
      if (ged) h += `<tr class="add"><td class="nm" colspan="${cols.length + 3}"><input type="text" placeholder="+ ${_('Add {term}', { term: esc(term) })}" data-add="${g.id}" aria-label="${_('Add {term} to {name}', { term: esc(term), name: esc(g.name) })}"></td></tr>`;
      // column summary row: numbers and formulas
      // status / dropdown columns get a colour battery (count on hover), checkboxes "x / y"
      const sumCols = cols.filter(c => c.type === 'numbers' || c.type === 'formula');
      const batCols = cols.filter(c => c.type === 'status' || c.type === 'dropdown' || c.type === 'checkbox');
      if ((sumCols.length || batCols.length) && items.length) {
        h += `<tr class="sum"><td class="nm" style="background:var(--soft)"></td><td class="upc"></td>${cols.map(c => {
          if (batCols.includes(c)) return `<td class="bat">${battery(c, items)}</td>`;
          if (!sumCols.includes(c)) return '<td></td>';
          const kind = c.settings.summary || (c.settings.unit === '%' || /margin|%/i.test(c.title) ? 'avg' : 'sum'); // percentages default to Average
          const vals = items.map(it => cellValue(F, it, c)).filter(x => x != null && x !== '').map(Number);
          const r = summary(kind, vals, items.length);
          //: only the value; a click opens the function / unit menu
          return `<td ${ed ? `class="ed sumc" data-a="summ" data-c="${c.id}" title="${_('Change summary')}"` : ''}><b title="${esc(String(kind === 'count' || kind === 'pct' ? r : numf(c, r)))}">${kind === 'count' || kind === 'pct' ? r : esc(numf(c, r))}</b><small>${SUMS.find(x => x[0] === kind)?.[1] ?? ''}</small></td>`;
        }).join('')}<td class="plus"></td></tr>`;
      }
      h += '</tbody></table></div>';
    }
    h += '</section>';
  });
  if (!h) h = `<p class="note">${_('Nothing matches this view yet.')}</p>`;
  return h + (ed && !flt && !gb ? `<button class="btn g" data-a="gadd">+ ${_('Add new group')}</button>` : '');
}
const BATC = ['#fdab3d', '#00c875', '#df2f4a', '#579bfc', '#9d50dd', '#ff007f', '#037f4c', '#ffcb00', '#66ccff', '#333333'];
function battery(c: Col, items: Item[]) {
  if (c.type === 'checkbox') { const n = items.filter(i => !!i.values[c.id]).length; return `<span class="ckn" title="${_('{n} of {all} checked', { n, all: items.length })}">${n} / ${items.length}</span>`; }
  const list: any[] = (c.type === 'status' ? c.settings.labels : c.settings.options) ?? [];
  const count = new Map<number, number>();
  let empty = 0;
  for (const i of items) {
    const v = i.values[c.id];
    const ids: number[] = v == null || v === '' ? [] : Array.isArray(v) ? v : [v];
    if (!ids.length) empty++;
    for (const x of ids) count.set(x, (count.get(x) ?? 0) + 1);
  }
  const total = [...count.values()].reduce((a, b) => a + b, 0) + empty;
  if (!total) return '';
  // instant tooltip "Done 3/11 (27%)", the count inside segments wide enough; dropdown/tag columns are not coloured
  const seg = (n: number, col: string, label: string) => `<i style="flex:${n};background:${esc(col)}" data-tip="${esc(label)} ${n}/${items.length} (${Math.round(n / items.length * 100)}%)"><em>${n}</em></i>`;
  const grey = ['#7d8590', '#a3a9b1'];
  return `<span class="battery ${c.type === 'status' ? '' : 'bgrey'}">${list.filter(l => count.get(l.id)).map((l, k) => seg(count.get(l.id)!, c.type === 'status' ? (l.color ?? BATC[list.indexOf(l) % BATC.length]) : grey[k % 2], l.label)).join('')}${empty ? seg(empty, '#d9dce1', _('Empty')) : ''}</span>`;
}
// unit for numbers and their summary (EUR / USD / number / %)
export const UNITS: [string, string][] = [['€', 'EUR'], ['$', 'USD'], ['', _('Number')], ['%', '%']];
export const SUMS: [string, string][] = [['sum', _('Sum')], ['avg', _('Average')], ['median', _('Median')], ['min', _('Min')], ['max', _('Max')], ['count', _('Count')], ['pct', '% filled']];
function summary(kind: string, vals: number[], rows: number): any {
  if (kind === 'count') return vals.length;
  if (kind === 'pct') return rows ? Math.round((vals.length / rows) * 100) + '%' : '0%';
  if (!vals.length) return kind === 'sum' ? 0 : null; // every number column shows its Sum, also when empty
  if (kind === 'avg') return vals.reduce((a, b) => a + b, 0) / vals.length;
  if (kind === 'min') return Math.min(...vals);
  if (kind === 'max') return Math.max(...vals);
  if (kind === 'median') { const s = [...vals].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  return vals.reduce((a, b) => a + b, 0);
}

function kanV(F: Full, v: View) {
  const c = F.columns.find(x => x.title === v.col && x.type === 'status');
  if (!c) return `<p class="note">${_('Pick a status column for this view in its menu.')}</p>`;
  const all = F.items.filter(i => !i.parent_id && match(F, i, v));
  const labs = [...(c.settings.labels ?? []), null];
  return '<div class="kan">' + labs.map((l: any) => {
    const its = all.filter(i => (i.values[c.id] ?? null) === (l ? l.id : null));
    if (!its.length && !l) return '';
    return `<div class="kcol"><h4 style="background:${esc(l ? l.color : '#c4c4c4')}">${esc(l ? l.label : _('No status'))} · ${its.length}</h4>${its.map(i => `<div class="kcard" data-i="${i.id}"><b>${esc(i.name)}</b> <button class="ub" data-a="upd" aria-label="${_('Open updates')}">${BUB}</button></div>`).join('')}</div>`;
  }).join('') + '</div>';
}

export function dateCol(F: Full, v: View) {
  return F.columns.find(x => x.title === v.col && (x.type === 'date' || x.type === 'timeline'))
    ?? F.columns.find(x => !x.is_subitem && (x.type === 'timeline' || x.type === 'date'));
}
export function dated(F: Full, v: View) {
  const c = dateCol(F, v);
  if (!c) return [];
  const out: { id: number; n: string; a: string; b: string; c: string; g: string; gid: number }[] = [];
  for (const it of F.items) {
    if (it.parent_id || !match(F, it, { ...v, month: undefined })) continue;
    const x = it.values[c.id];
    if (!x) continue;
    const g = F.groups.find(gg => gg.id === it.group_id);
    out.push({ id: it.id, n: it.name, a: typeof x === 'object' ? x.from : x, b: typeof x === 'object' ? x.to : x, c: g?.color ?? '#579bfc', g: g?.name ?? '', gid: g?.id ?? 0 });
  }
  return out;
}

function calV(F: Full, v: View, ed: boolean) {
  if (!dateCol(F, v)) return `<p class="note">${_('Add a Date or Timeline column to use the calendar.')}</p>`;
  const m = S.calm[F.board.id] || today().slice(0, 7), y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1;
  const ev = dated(F, v);
  const first = (new Date(y, mo, 1).getDay() + 6) % 7, n = new Date(y, mo + 1, 0).getDate(), td = today();
  let h = `<div class="tools"><button class="btn g" data-a="calm" data-d="-1" aria-label="${_('Previous month')}">‹</button><b>${MF[mo]} ${y}</b><button class="btn g" data-a="calm" data-d="1" aria-label="${_('Next month')}">›</button><button class="btn g caltoday" data-a="calm" data-d="0" aria-label="${_('Go to this month')}">${_('Today')}</button>${ed ? `<span class="lbl">${_('Click a day to add, click an entry to edit')}</span>` : ''}</div><div class="calbox" style="--calz:${calZoom()}"><div style="overflow-x:auto"><div class="cal">`
    + [_('Mon'), _('Tue'), _('Wed'), _('Thu'), _('Fri'), _('Sat'), _('Sun')].map(d => `<div class="dh">${d}</div>`).join('');
  for (let i = 0; i < first; i++) h += '<div></div>';
  for (let d = 1; d <= n; d++) {
    const ds = m + '-' + String(d).padStart(2, '0');
    h += `<div class="day ${ds === td ? 'td' : ''}" ${ed ? `data-a="cday" data-d="${ds}"` : ''}><span class="dn">${d}</span>${ev.filter(e => e.a <= ds && ds <= e.b).map(e => `<button class="ev" ${ed ? `data-a="cev" data-i="${e.id}" draggable="true" data-ev="${e.id}"` : ''} style="background:${esc(e.c)}" title="${esc(e.n + ' · ' + e.g)}">${esc(e.n)}</button>`).join('')}</div>`;
  }
  for (let i = (first + n) % 7; i && i < 7; i++) h += '<div></div>';
  // size control bottom-right ; entries scale; remembered per user
  const z = calZoom();
  return h + `</div></div><div class="calzoom"><button class="cb" data-a="calz" data-d="-0.25" aria-label="${_('Smaller calendar')}">−</button><input type="range" id="calz" min="0.75" max="2.5" step="0.05" value="${z}" aria-label="${_('Calendar size')}"><button class="cb" data-a="calz" data-d="0.25" aria-label="${_('Bigger calendar')}">+</button></div></div>`;
}
/** calendar size (1 = default), from the user's prefs */
export function calZoom(): number { const z = Number(JSON.parse(S.me?.prefs || '{}').calz); return z >= 0.75 && z <= 2.5 ? z : 1; }

function ganV(F: Full, v: View) {
  const c = dateCol(F, v);
  if (!c) return `<p class="note">${_('Add a Date or Timeline column to use the Gantt.')}</p>`;
  const sg = F.columns.find(x => x.title === 'Show in Gantt' && x.type === 'checkbox');
  const rows: GanttRow[] = [];
  F.groups.forEach(g => {
    // the team view also shows internal rows (greyed, "INTERNAL"); the Client view shows only what the client sees
    const its = F.items.filter(i => i.group_id === g.id && !i.parent_id && (!sg || i.values[sg.id] || !S.client) && (!S.q || i.name.toLowerCase().includes(S.q.toLowerCase())));
    if (!its.length) return;
    rows.push({ h: 1, g });
    its.forEach(i => { const [a, e] = span(i.values[c.id]); rows.push({ g, name: i.name, a, e, ca: isClientStep(i.name), int: !!sg && !i.values[sg.id] }); });
  });
  const proj = !!F.board.meta?.project;
  const tools = proj ? `<div class="tools"><label class="chk"><input type="checkbox" id="gcv" ${S.client ? 'checked' : ''}> ${_('Client view')}</label><button class="btn g" data-a="gpdf">${_('Download PDF')}</button><button class="btn g" data-a="gshare">${_('Share link')}</button>${F.board.meta.share && F.board.level === 'edit' ? `<button class="btn g" data-a="gunshare">${_('Stop sharing')}</button>` : ''}</div>` : '';
  const h = ganttHTML(rows, today());
  // the client view shows only the board name and the chart (no extra captions)
  if (S.client && proj) return tools + `<p class="note cvnote">${_('Client view: exactly what the client sees on the share link. Internal rows are hidden.')}</p><div class="card gcard"><div class="gch2">${logoHTML()}<b style="font:900 20px var(--display)">${esc(F.board.name.replace(/^\s*\d{3,}\s*\|\s*/, ''))}</b></div>${h}</div>`;
  return tools + h + (sg ? `<p class="note">${_('Rows come from the Main table. Untick "Show in Gantt" on a row to keep it internal.')}</p>` : '');
}

// Project card: package and returning client come from the Project Register row (read-only then); the two links are set here.
function projCard(F: Full) {
  const p = F.board.meta.project, adm = S.me?.role === 'admin', own = adm && !p.src_item;
  const lk = (k: 'brief' | 'folder', label: string, ic: string, col: string) => `<div class="lk">${p[k] ? `<a class="lka" href="${href(/^https?:\/\//i.test(p[k]) ? p[k] : 'https://' + p[k])}" target="_blank" rel="noopener"><span class="lic" style="background:${col}">${ic}</span><span>${label}<small>${_('Opens in a new tab')}</small></span></a>` : `<span class="lic" style="background:#c4c4c4">${ic}</span><span>${label}<small>${_('Not linked yet')}</small></span>`}${adm ? `<button class="cb" data-a="setlink" data-k="${k}">${p[k] ? _('Edit') : _('Add link')}</button>` : ''}</div>`;
  return `<div class="pc"><div class="card"><h5>${_('Project')}</h5><div class="pr"><span>${_('Package')}</span>${own ? `<input type="text" class="ppkg" data-a="ppkg" value="${esc(p.pkg ?? '')}" placeholder="${_('Not set')}" aria-label="${_('Package')}">` : `<b style="font-size:13px">${esc(p.pkg || _('Not set'))}</b>`}</div>
    <div class="pr"><span>${_('Returning client')}</span>${own ? `<label class="chk"><input type="checkbox" data-a="pret" ${p.ret ? 'checked' : ''} aria-label="${_('Returning client')}"> ${p.ret ? _('Yes') : _('No')}</label>` : `<b style="font-size:13px">${p.ret ? _('Yes') : _('No')}</b>`}</div></div>
  <div class="card"><h5>${_('Project links')}</h5><div style="display:grid;gap:12px">${lk('brief', _('Project brief'), 'B', 'var(--link)')}${lk('folder', _('Project folder'), 'F', 'var(--ink)')}</div></div></div>`;
}
