// What people send is checked here before it is stored: colours, links, column settings, view filters, board settings.
// The client escapes everything again when it draws a page; this is the first of the two locks.
import { safeLink } from '../shared/links.js';
import { isHex } from '../shared/palettes.js';

const GREY = '#c4c4c4';
export const cleanColor = (c: unknown, other = GREY) => (isHex(c) ? c : other);

export function cleanLink(v: unknown): string {
  const s = safeLink(v);
  if (s === null) throw new Error('Only http, https and mailto links work');
  return s;
}

/** The files of a cell: uploaded here, or links. */
export function cleanFiles(v: unknown): { name: string; url: string }[] | null {
  if (!Array.isArray(v)) return null;
  const out = v.filter(f => f && typeof f === 'object' && f.url).map(f => ({ name: String(f.name ?? 'file'), url: cleanLink(f.url) }));
  return out.length ? out : null;
}

const TEXT = ['unit', 'summary', 'formula', 'label', 'board_key', 'rel_title', 'col'], FLAG = ['unit_after', 'default', 'no_mywork'], NUM = ['board_id', 'rel'];
/** Column settings: known keys only, each with the type it must have. */
export function cleanSettings(v: unknown): Record<string, any> {
  const s = (v && typeof v === 'object' ? v : {}) as Record<string, any>, out: Record<string, any> = {};
  for (const k of TEXT) if (typeof s[k] === 'string') out[k] = s[k];
  for (const k of FLAG) if (s[k] != null) out[k] = !!s[k];
  for (const k of NUM) if (Number.isSafeInteger(Number(s[k])) && Number(s[k]) > 0) out[k] = Number(s[k]);
  if (isHex(s.color)) out.color = s.color;
  if (Array.isArray(s.progress_cols)) out.progress_cols = s.progress_cols.map(Number).filter(Number.isSafeInteger);
  if (Array.isArray(s.labels)) out.labels = list(s.labels).map(l => ({ id: Number(l.id), label: String(l.label ?? ''), color: cleanColor(l.color) }));
  if (Array.isArray(s.options)) out.options = list(s.options).map(l => ({ id: Number(l.id), label: String(l.label ?? ''), ...(isHex(l.color) ? { color: l.color } : {}) }));
  return out;
}
const list = (a: any[]) => a.filter(l => l && typeof l === 'object' && Number.isSafeInteger(Number(l.id)));

/** Filters of a view, groups of filters included. */
export function cleanFilters(v: unknown, deep = 0): any[] {
  if (!Array.isArray(v) || deep > 3) return [];
  return v.filter(f => f && typeof f === 'object').map(f => ({
    ...(Number(f.col) ? { col: Number(f.col) } : {}), op: String(f.op ?? '').replace(/[^a-z_]/g, ''),
    ...(typeof f.val === 'number' || typeof f.val === 'boolean' ? { val: f.val } : f.val != null ? { val: String(f.val) } : {}),
    ...(f.op === 'group' ? { mode: f.mode === 'or' ? 'or' : 'and', sub: cleanFilters(f.sub, deep + 1) } : {}),
  }));
}

/** Board settings people may change from a page. The share key, the schedule's owner and the link to the register are set by the server only. */
export function cleanMeta(cur: any, v: any): any {
  const out = { ...cur };
  if ('pin' in v) out.pin = v.pin == null ? null : String(v.pin);
  for (const k of ['name_width', 'sub_name_width']) if (Number.isFinite(v[k])) out[k] = Math.max(60, Math.min(900, Math.round(v[k])));
  if (Array.isArray(v.pbtn)) out.pbtn = v.pbtn.map(Number).filter(Number.isSafeInteger);
  if (cur.project && v.project && typeof v.project === 'object') {
    const p = v.project;
    out.project = { ...cur.project, ...(typeof p.pkg === 'string' ? { pkg: p.pkg } : {}), ...(typeof p.ret === 'boolean' ? { ret: p.ret } : {}),
      ...(typeof p.brief === 'string' ? { brief: cleanLink(p.brief) } : {}), ...(typeof p.folder === 'string' ? { folder: cleanLink(p.folder) } : {}) };
  }
  return out;
}
