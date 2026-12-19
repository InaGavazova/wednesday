// Shared client state and small helpers.
import { safeLink } from '../shared/links.js';
import { _, _n } from './i18n.js';
export type User = { id: number; name: string; email?: string; role: 'admin' | 'member'; must_change_password?: number; active?: number; photo?: string | null; department?: string; job?: string; kind?: string; prefs?: string };
export type BoardRef = { id: number; workspace_id: number; folder_id: number | null; key: string | null; kind: 'board' | 'page'; name: string; level: 'view' | 'edit' };
export type Folder = { id: number; workspace_id: number; name: string; position: number };
export type Workspace = { id: number; key: string; name: string; emoji: string; level: 'none' | 'view' | 'edit'; folders: Folder[]; boards: BoardRef[] };
export type View = { n: string; t: 'table' | 'cal' | 'gantt' | 'kanban' | 'hub'; col?: string; month?: string; filters?: Filter[]; fmode?: 'and' | 'or'; sort?: { col: number; dir: 'asc' | 'desc' }; hide?: number[]; groupBy?: number };
export type Filter = { col: number; op: 'is' | 'is_not' | 'empty' | 'not_empty' | 'contains' | 'not_contains' | 'eq' | 'neq' | 'gt' | 'lt' | 'today' | 'this_week' | 'overdue' | 'before' | 'after' | 'between' | 'checked' | 'unchecked' | 'group'; val?: any; sub?: Filter[]; mode?: 'and' | 'or' };
export type Col = { id: number; title: string; type: string; settings: any; width: number; is_subitem: number; position: number };
export type Group = { id: number; name: string; color: string; position: number };
export type Item = { id: number; group_id: number | null; parent_id: number | null; name: string; position: number; created_by?: number | null; created_at?: string; updated_at?: string; values: Record<number, any> };
export type Board = { id: number; key: string | null; name: string; description: string; term: string; views: View[]; automations: any[]; meta: any; level: 'view' | 'edit'; workspace_id: number; owner_id?: number | null; created_by?: number | null; created_at?: string };
export type Full = { board: Board; groups: Group[]; columns: Col[]; items: Item[]; linked?: Record<number, { name: string; board_id: number }> };

export const S = {
  me: null as User | null,
  users: [] as User[],
  tree: [] as Workspace[],
  fresh: {} as Record<number, number>, // item id -> time added; new items stay visible in filtered views for a minute
  sel: new Set<number>(), // selected rows on the Main table (bulk actions)
  ws: '' as string,
  cur: 'pg-mywork' as string,
  board: null as Full | null,
  view: {} as Record<number, number>,
  col: {} as Record<string, boolean>,
  q: '',
  person: 0,
  calm: {} as Record<number, string>,
  upd: null as null | { itemId: number; boardId: number },
  keep: {} as Record<string, any>,
  client: false,
};

export const $ = (id: string) => document.getElementById(id)!;
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const MN = [_('Jan'), _('Feb'), _('Mar'), _('Apr'), _('May'), _('Jun'), _('Jul'), _('Aug'), _('Sep'), _('Oct'), _('Nov'), _('Dec')];
export const MF = [_('January'), _('February'), _('March'), _('April'), _('May'), _('June'), _('July'), _('August'), _('September'), _('October'), _('November'), _('December')];
export const fd = (d?: string | null) => (d ? `${MN[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}` : '');
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());

const AV = ['#EC4C67', '#3BA3C6', '#9d50dd', '#00a35f', '#e08a1e', '#784bd1', '#d6409f', '#7f5347', '#037f4c', '#216edf'];
export const userColor = (id: number) => AV[id % AV.length];
export const initials = (n: string) => n.split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase();
export const firstName = (n: string) => n.split(/\s+/)[0];
export const avs = (ids?: number[]) => (ids ?? []).map(id => {
  const u = S.users.find(x => x.id === id);
  return u ? avOne(u) : '';
}).join('');
/** real profile photos everywhere, initials only when there is no photo. */
export const avOne = (u: { id: number; name: string; photo?: string | null }, cls = 'av') => u.photo
  ? `<img class="${cls} ph" src="/api/files/${esc(u.photo)}" alt="" title="${esc(u.name)}" loading="lazy">`
  : `<span class="${cls}" style="background:${userColor(u.id)}" title="${esc(u.name)}">${esc(initials(u.name))}</span>`;
export const isAdmin = () => S.me?.role === 'admin';

export async function api<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error ? _(data.error) : r.statusText), { status: r.status });
  return data as T;
}

/** Upload one file; returns the stored id and name. */
export async function upload(f: File): Promise<{ id: string; name: string; url: string }> {
  const r = await fetch('/api/uploads', { method: 'POST', headers: { 'x-filename': encodeURIComponent(f.name), 'content-type': 'application/octet-stream' }, body: f });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ? _(data.error) : (r.status === 413 ? _('The file is too big (max 25 MB)') : r.statusText));
  return data;
}
/** An address that is safe to click, escaped for href="". The server refuses the others; this is the second lock. */
export const href = (u: unknown) => esc(safeLink(u) ?? '#');
export const fileTag = (f: { id: string; name: string }) => `[[file:${f.id}|${f.name.replace(/[|\]]/g, '_')}]]`;
export function fileHTML(id: string, name: string) {
  const url = `/api/files/${id}?n=${encodeURIComponent(name)}`;
  return /\.(png|jpe?g|gif|webp)$/i.test(id)
    ? `<a class="att img" href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="${name}" loading="lazy"><span>${name}</span></a>`
    : `<a class="att" href="${url}" target="_blank" rel="noopener">${CLIP}${name}</a>`;
}

/** A toast, optionally with a link button (e.g. "Open Opportunities"). `go` is a route id like "pg-archive" or "b12". */
// dark bar at the bottom centre; with a link or Undo it stays 30 s, pauses on hover, has ✕
export function toast(t: string, link?: { label: string; go: string } | null, undo?: string) {
  const e = $('toast');
  e.innerHTML = `<span>${esc(t)}</span>` + (link ? ` <button class="tlink" data-a="go" data-id="${esc(link.go)}">${esc(link.label)}</button>` : '')
    + (undo ? ` <button class="tlink" data-a="undo" data-tok="${esc(undo)}">${_('Undo')}</button>` : '') + ((link || undo) ? ` <button class="tx" data-a="toastx" aria-label="${_('Close')}">✕</button>` : '');
  e.style.display = 'block';
  const ms = link || undo ? 30000 : 3200;
  const arm = () => { clearTimeout((toast as any).t); (toast as any).t = setTimeout(() => (e.style.display = 'none'), ms); };
  e.onmouseenter = () => clearTimeout((toast as any).t);
  e.onmouseleave = arm;
  arm();
}

/** workspace icons: a rounded square in the workspace's pastel colour, emoji (or the first letter) inside */
export const TINTS = ['#FDE2E4', '#FFF1C2', '#DDEBFF', '#DFF5E7', '#FFE6D5', '#F3E3FF', '#DDF4F7', '#ECECEC', '#EFE6DA', '#E3F0FF'];
export const wsTint = (w: any) => (/^#[0-9a-f]{6}$/i.test(w.color ?? '') ? String(w.color).toUpperCase() : '#ECECEC');
export const wsIcon = (w: any) => `<span class="wsi2" style="background:${wsTint(w)}">${w.emoji ? esc(w.emoji) : esc((w.name || '?').trim()[0].toUpperCase())}</span>`;
/** emoji choice = a picker grid, not typing */
export const EMOJI: [string, string[]][] = [
  [_('Work'), ['🎬', '🗂️', '💰', '🤝', '📣', '🧭', '🔒', '📦', '📁', '📊', '📈', '🗓️', '📝', '📌', '💼', '🧾', '🏷️', '🔧', '⚙️', '🧪', '🎯', '🚀', '💡', '🔔']],
  [_('Creative'), ['🎨', '✏️', '🖌️', '🎞️', '📷', '🎥', '🎧', '🎵', '🖼️', '🧩', '🪄', '✨', '🌈', '🎭', '📚', '🔍']],
  [_('People & nature'), ['🐝', '🐙', '🦊', '🐼', '🦄', '🌱', '🌸', '🌍', '☀️', '🌙', '⭐', '🔥', '❤️', '😊', '👋', '🙌']],
  [_('Symbols'), ['✅', '⚡', '💎', '🏆', '🎁', '🪐', '🏠', '🛒', '💬', '📍', '🔑', '🧠', '♻️', '⏳', '🅰️', '🆕']],
];
export const emojiGrid = (a: string, cur: string, extra = '') => `<div class="egrid">${EMOJI.map(([t, es]) => `<div class="pop-sec">${t}</div><div class="erow">${es.map(e => `<button type="button" class="eb ${e === cur ? 'on' : ''}" data-a="${a}" data-e="${e}" ${extra} aria-label="${e}">${e}</button>`).join('')}</div>`).join('')}<button type="button" class="lnkb" data-a="${a}" data-e="" ${extra}>${_('No emoji')}</button></div>`;
/** the attach icon in the same line style as the other icons (replaces the 📎 emoji) */
export const CLIP = '<svg class="clip lic" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13V3.5M6.5 7 10 3.5 13.5 7"/><path d="M3.5 12.5v2.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-2.5"/></svg>';
export const CHEV = '<svg class="lic" width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// rounded speech bubble with a plus, 22px, 1.6 stroke
export const BUB = '<svg class="lic bub" width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 16.5c3.9 0 7-2.9 7-6.5S13.9 3.5 10 3.5 3 6.4 3 10c0 1.3.4 2.5 1.1 3.5L3.5 17l3.4-1.1c.9.4 2 .6 3.1.6z"/><path d="M10 7.5v5M7.5 10h5"/></svg>';
const lic = (d: string) => `<svg class="lic" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const GRID = lic('<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>');
export const PLUS = lic('<path d="M8 3v10M3 8h10"/>');
export const LIST = lic('<circle cx="3" cy="4.5" r=".6"/><circle cx="3" cy="8" r=".6"/><circle cx="3" cy="11.5" r=".6"/><path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5"/>');
/** thin line pin: grey when off, dark when on (colour from CSS) */
export const PIN = '<svg class="lic pin" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 2.5h5M6.5 2.5v3.8L4.5 9h7L9.5 6.3V2.5M8 9v4.5"/></svg>';
export const BELL = '<svg class="lic" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4.5 13V8a4.5 4.5 0 019 0v5l1.2 1.3H3.3zM7.5 15.5a1.6 1.6 0 003 0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>';

// Dropdown registry: a button that opens a list in the popover.
export let DDR: { os: [string, string][]; on: (v: string) => void; val: string }[] = [];
export const resetDDR = () => { DDR = []; };
export function sel(opts: (string | [string, string])[], val: string, on: (v: string) => void, o: { cls?: string; aria?: string; ph?: string } = {}) {
  const os = opts.map(x => (Array.isArray(x) ? x : [x, x])) as [string, string][];
  const i = DDR.push({ os, on, val }) - 1;
  const cur = os.find(x => x[0] === val);
  return `<button type="button" class="dd ${o.cls || ''}" data-a="ddo" data-i="${i}" aria-haspopup="listbox" aria-label="${esc(o.aria || '')}"><span>${esc(cur && cur[1] ? cur[1] : o.ph || _('Select'))}</span>${CHEV}</button>`;
}

// ---- formula: {Column} refs, + - * / ( ), ROUND(x[, digits]), DAYS(a, b), TODAY(); division by zero gives 0.
// Date columns count as days, so DAYS(TODAY(), {Creation Log}) is the age in days.
export function evalFormula(expr: string, get: (title: string) => number): number | null {
  const toks = expr.match(/\{[^}]+\}|ROUND|DAYS|TODAY|\d+(?:\.\d+)?|[-+*/(),]/gi);
  if (!toks) return null;
  let i = 0;
  const peek = () => toks[i];
  const prim = (): number => {
    const t = toks[i++];
    if (t === '(') { const v = sum(); i++; return v; }
    const T = t?.toUpperCase();
    if (T === 'ROUND') { i++; const v = sum(); let d = 0; if (peek() === ',') { i++; d = sum(); } i++; const k = 10 ** Math.max(0, Math.round(d)); return Math.round(v * k) / k; }
    if (T === 'DAYS') { i++; const a = sum(); i++; const b = sum(); i++; return a - b; }
    if (T === 'TODAY') { i += 2; return Math.floor(Date.parse(today() + 'T00:00:00Z') / 864e5); }
    if (t === '-') return -prim();
    if (t?.startsWith('{')) return get(t.slice(1, -1));
    return Number(t);
  };
  const prod = (): number => {
    let v = prim();
    while (peek() === '*' || peek() === '/') { const op = toks[i++]; const r = prim(); v = op === '*' ? v * r : r === 0 ? 0 : v / r; }
    return v;
  };
  const sum = (): number => {
    let v = prod();
    while (peek() === '+' || peek() === '-') { const op = toks[i++]; const r = prod(); v = op === '+' ? v + r : v - r; }
    return v;
  };
  try { const v = sum(); return Number.isFinite(v) ? v : null; } catch { return null; }
}
/** English plural of a board's item word: Activity -> Activities, Box -> Boxes, Item -> Items */
export const plural = (w: string, n: number) => n === 1 ? w : /[^aeiou]y$/i.test(w) ? w.slice(0, -1) + 'ies' : /(s|x|z|ch|sh)$/i.test(w) ? w + 'es' : w + 's';
